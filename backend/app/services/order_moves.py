"""Moving items between orders: split an order, merge two orders, move items to another table (FR-ORD-011, FR-POS-011, BR-032).

Only unpaid counter and table orders of the same type and business day take part. Kitchen tickets follow their items, so
the kitchen screen always shows the right order. Nothing is priced again: names, prices and options stay as they were sold.
"""
import uuid
from decimal import Decimal

from sqlalchemy import select

from app.core.dependencies import Ctx
from app.core.exceptions import BusinessRuleError, Conflict, NotFound
from app.core.realtime import emit
from app.models import Bill, KitchenTicket, KitchenTicketItem, Order, OrderDiscount, OrderItem, OrderItemModifier, RestaurantTable
from app.services import orders as osvc
from app.services import printing
from app.services.platform import audit, next_number
from app.utils.timeutil import utcnow

_COPIED = [c.key for c in OrderItem.__table__.columns if c.key not in ("id", "version", "updated_at")]


def _lock(ctx: Ctx, *ids: uuid.UUID) -> list[Order]:
    """Lock the orders in one fixed order (two people merging both ways can't block each other), then check access."""
    ctx.db.execute(select(Order.id).where(Order.id.in_(ids)).order_by(Order.id).with_for_update())
    return [osvc.get_order(ctx, i, lock=True) for i in ids]


def _check(ctx: Ctx, order: Order) -> None:
    osvc.ensure_editable(order)
    if order.channel != "POS" or order.order_type == "Delivery":
        raise Conflict("ORDER_NOT_MOVABLE", f"Order {order.order_no} is an online or delivery order. Its items can't be moved.")
    bills = ctx.db.scalars(select(Bill).where(Bill.order_id == order.id, Bill.status != "Void")).all()
    if any(b.paid_total > 0 or b.refunded_total > 0 for b in bills):
        raise Conflict("ORDER_PARTLY_PAID", f"Order {order.order_no} already has a payment, so its items can't be moved.")
    if ctx.db.scalar(select(OrderDiscount.id).where(OrderDiscount.order_id == order.id, OrderDiscount.removed_at.is_(None), OrderDiscount.order_item_id.is_(None),
                                                    OrderDiscount.promotion_id.is_(None)).limit(1)):
        raise Conflict("ORDER_DISCOUNT_APPLIED", f"Order {order.order_no} has a discount on the whole order. Remove it first, then apply it again after moving.")
    for b in bills:
        b.status = "Void"  # unpaid bills are printed again from the new totals


def _split_line(ctx: Ctx, item: OrderItem, quantity: Decimal, parent_id: uuid.UUID | None = None) -> OrderItem:
    """Take part of a line off as its own line. split_from_id links the parts for stock returns (recipes.reverse_consumption)."""
    db = ctx.db
    part = OrderItem(**{k: getattr(item, k) for k in _COPIED})
    part.quantity = quantity
    if item.sent_at:
        part.split_from_id = item.split_from_id or item.id  # a line not yet sent has no ingredients posted to share
    if parent_id:
        part.parent_item_id = parent_id
    item.quantity -= quantity
    db.add(part)
    db.flush()
    for m in db.scalars(select(OrderItemModifier).where(OrderItemModifier.order_item_id == item.id)).all():
        db.add(OrderItemModifier(order_item_id=part.id, modifier_id=m.modifier_id, group_id=m.group_id, name_snapshot=m.name_snapshot,
                                 price_delta_snapshot=m.price_delta_snapshot, quantity=m.quantity))
    for ti in db.scalars(select(KitchenTicketItem).where(KitchenTicketItem.order_item_id == item.id)).all():
        ti.quantity = item.quantity
        db.add(KitchenTicketItem(ticket_id=ti.ticket_id, order_item_id=part.id, quantity=quantity, action=ti.action))
    db.flush()
    return part


def _pick(ctx: Ctx, source: Order, lines: list[dict]) -> list[OrderItem]:
    """The order lines to move, combos with everything in them; part quantities become lines of their own."""
    picked: list[OrderItem] = []
    seen: set[uuid.UUID] = set()
    for ln in lines:
        item = osvc.find_item(source, ln["order_item_id"])
        if item.id in seen:
            raise BusinessRuleError("VALIDATION_ERROR", "The same item is listed twice.")
        seen.add(item.id)
        if item.item_status == "Cancelled":
            raise Conflict("ITEM_CANCELLED", "This item is cancelled.")
        if item.parent_item_id:
            raise Conflict("COMBO_PART", "This item is part of a combo. Move the whole combo instead.")
        kids = osvc.combo_children(source, item)
        quantity = ln.get("quantity") or item.quantity
        if quantity > item.quantity:
            raise BusinessRuleError("QUANTITY_TOO_HIGH", f"Only {item.quantity.normalize():f} × {item.item_name_en_snapshot} is on this order.")
        if quantity < item.quantity:
            if ctx.db.scalar(select(OrderDiscount.id).where(OrderDiscount.order_item_id == item.id, OrderDiscount.removed_at.is_(None), OrderDiscount.promotion_id.is_(None))):
                raise Conflict("ITEM_DISCOUNT_APPLIED", "This item has a discount. Move all of it, or remove the discount first.")
            part = _split_line(ctx, item, quantity)
            kids = [_split_line(ctx, k, quantity, part.id) for k in kids]
            item = part
        picked += [item, *kids]
    return picked


def _move_tickets(ctx: Ctx, source: Order, target: Order, moved: set[uuid.UUID]) -> set[str]:
    """Re-point a kitchen ticket whose items all moved; otherwise the moved items get a ticket of their own with the same age."""
    db = ctx.db
    stations = set()
    for t in db.scalars(select(KitchenTicket).where(KitchenTicket.order_id == source.id, KitchenTicket.ticket_type.in_(("New", "Addition")))).all():
        going = [ti for ti in t.items if ti.order_item_id in moved]
        if not going:
            continue
        stations.add(t.station_code)
        if len(going) == len(t.items):
            t.order_id = target.id
            continue
        new = KitchenTicket(branch_id=t.branch_id, business_date=target.business_date, order_id=target.id, station_code=t.station_code, ticket_type=t.ticket_type,
                            ticket_no=next_number(db, ctx.branch_id, "TICKET", target.business_date.isoformat()), priority=t.priority, created_at=t.created_at,
                            delivered_at=t.delivered_at, printed_at=t.printed_at, bumped_at=t.bumped_at)
        db.add(new)
        db.flush()
        for ti in going:
            db.add(KitchenTicketItem(ticket_id=new.id, order_item_id=ti.order_item_id, quantity=ti.quantity, action=ti.action))
            db.delete(ti)
        db.flush()
        db.expire(t)
    return stations


def _move(ctx: Ctx, source: Order, target: Order, items: list[OrderItem]) -> None:
    db = ctx.db
    ids = {i.id for i in items}
    before = source.gross_total + target.gross_total
    for d in db.scalars(select(OrderDiscount).where(OrderDiscount.order_id == source.id, OrderDiscount.order_item_id.in_(ids), OrderDiscount.removed_at.is_(None))).all():
        if d.promotion_id:
            d.removed_at = utcnow()  # automatic promotions are worked out again for both orders
        else:
            d.order_id = target.id
    db.flush()
    stations = _move_tickets(ctx, source, target, ids)
    for i in items:
        i.order_id = target.id
    if any(i.item_status != "Pending" for i in items):
        target.order_status, target.held_label = "Open", None
    db.flush()
    db.refresh(source)
    db.refresh(target)
    osvc.recalc(ctx, target)
    osvc.recalc(ctx, source)
    assert source.gross_total + target.gross_total == before  # BR-032: moving never changes what was sold
    for code in stations:
        emit(db, f"station:{ctx.branch_id}:{code}", "kitchen.ticket.created", {"order_id": str(target.id), "order_no": target.order_no})


def _sync_table(ctx: Ctx, order: Order) -> None:
    """The table's colour follows what its order now holds."""
    if not order.table_id or order.order_status != "Open":
        return
    table = ctx.db.get(RestaurantTable, order.table_id, with_for_update=True)
    osvc.set_table_state(ctx, table, "Served" if order.kitchen_status == "Served" else "Ordering", force=True)


def _close_if_empty(ctx: Ctx, source: Order, target: Order) -> bool:
    if osvc.live_items(source):
        return False
    db = ctx.db
    reason = f"Merged into order {target.order_no}"
    was = source.order_status
    source.order_status, source.cancelled_at, source.cancel_reason, source.merged_into_id = "Cancelled", utcnow(), reason, target.id
    db.flush()
    osvc.recalc(ctx, source)  # gives back promotion codes
    guests = source.guest_count or 0
    if source.table_id != target.table_id:
        if guests:
            target.guest_count = (target.guest_count or 0) + guests
            if target.table_id:
                db.get(RestaurantTable, target.table_id, with_for_update=True).guest_count += guests
        if source.table_id and not osvc.table_has_other_orders(ctx, source):
            osvc.set_table_state(ctx, db.get(RestaurantTable, source.table_id, with_for_update=True), "Cleaning", force=True)
    osvc.log_event(ctx, source, "cancelled", {"reason": reason})
    audit(db, ctx, "order.cancel", "Order", source.id, before={"status": was}, after={"status": "Cancelled", "merged_into": target.order_no}, reason=reason)
    return True


def _finish(ctx: Ctx, source: Order, target: Order, items: list[OrderItem], event: str) -> None:
    lines = [{"name": i.item_name_en_snapshot, "quantity": i.quantity} for i in items if not i.parent_item_id]
    osvc.log_event(ctx, source, "items_moved_out", {"to": target.order_no, "items": lines})
    osvc.log_event(ctx, target, "items_moved_in", {"from": source.order_no, "items": lines})
    audit(ctx.db, ctx, event, "Order", source.id, after={"from": source.order_no, "to": target.order_no, "target_id": target.id, "items": [str(i.id) for i in items],
                                                         "source_total": source.grand_total, "target_total": target.grand_total})
    if source.table_id != target.table_id:
        printing.on_change(ctx, target, [i for i in items if i.item_status in osvc.ACTIVE_KITCHEN + ("Ready",)], "Move", printing.MOVED)
    closed = _close_if_empty(ctx, source, target)
    _sync_table(ctx, target)
    if not closed:
        _sync_table(ctx, source)
    for o in (source, target):
        emit(ctx.db, f"branch:{ctx.branch_id}", "order.updated", {"order_id": str(o.id), "kitchen_status": o.kitchen_status})


def _same_kind(source: Order, target: Order) -> None:
    if source.id == target.id:
        raise BusinessRuleError("SAME_ORDER", "Choose a different order.")
    if source.order_type != target.order_type:
        raise Conflict("ORDER_TYPE_DIFFERENT", "Dine-in and takeaway orders can't be combined, because their charges can differ.")
    if source.business_date != target.business_date:
        raise Conflict("BUSINESS_DATE_DIFFERENT", "These orders belong to different business days.")


def _new_order(ctx: Ctx, source: Order, table_id: uuid.UUID | None) -> Order:
    """An empty order like the source, on the same table (separate bill) or on a free one. It keeps the source's server."""
    if table_id and table_id != source.table_id:
        if source.order_type != "DineIn":
            raise BusinessRuleError("TABLE_NOT_ALLOWED", "Only dine-in items can move to a table.")
        table = ctx.db.scalar(select(RestaurantTable).where(RestaurantTable.id == table_id, RestaurantTable.branch_id == ctx.branch_id, RestaurantTable.is_active).with_for_update())
        if table is None:
            raise NotFound("Table")
        if table.service_state not in ("Available", "Reserved"):
            raise Conflict("TABLE_NOT_AVAILABLE", f"Table {table.table_code} is in use. Choose the order on that table instead.")
    target = osvc.create_order(ctx, {"order_type": source.order_type, "table_id": table_id or source.table_id, "table_tag": source.table_tag, "customer_name": source.customer_name,
                                     "customer_phone": source.customer_phone, "pickup_name": source.pickup_name})
    target.server_user_id, target.business_date = source.server_user_id, source.business_date
    if table_id and table_id != source.table_id:
        ctx.db.get(RestaurantTable, table_id).server_user_id = source.server_user_id
    ctx.db.flush()
    return target


def move_items(ctx: Ctx, source_id: uuid.UUID, lines: list[dict], target_id: uuid.UUID | None, table_id: uuid.UUID | None, version: int | None = None) -> tuple[Order, Order]:
    """Move lines to another order, to a free table, or (with neither given) to a new order at the same table."""
    ctx.require("orders.transfer")
    osvc.ensure_day_open(ctx)
    if target_id and table_id:
        raise BusinessRuleError("VALIDATION_ERROR", "Choose an order or a table, not both.")
    if target_id:
        source, target = _lock(ctx, source_id, target_id)
        _same_kind(source, target)
        _check(ctx, target)
    else:
        (source,), target = _lock(ctx, source_id), None
    osvc.check_version(source, version)
    _check(ctx, source)
    items = _pick(ctx, source, lines)
    if target is None:
        if {i.id for i in osvc.live_items(source)} <= {i.id for i in items}:
            raise BusinessRuleError("NOTHING_LEFT", "Leave at least one item on this order. To move everything, move the whole order to another table.")
        if source.business_date != ctx.business_date():
            raise Conflict("BUSINESS_DATE_DIFFERENT", "This order belongs to an earlier business day, so it can't be split.")
        target = _new_order(ctx, source, table_id)
    _move(ctx, source, target, items)
    _finish(ctx, source, target, items, "order.move_items")
    return source, target


def merge(ctx: Ctx, target_id: uuid.UUID, source_id: uuid.UUID, version: int | None = None) -> tuple[Order, Order]:
    """Bring every item of another order into this one; the other order closes and its table is freed."""
    ctx.require("orders.transfer")
    osvc.ensure_day_open(ctx)
    source, target = _lock(ctx, source_id, target_id)
    _same_kind(source, target)
    osvc.check_version(target, version)
    _check(ctx, source)
    _check(ctx, target)
    items = osvc.live_items(source)
    if not items:
        raise BusinessRuleError("ORDER_EMPTY", f"Order {source.order_no} has no items to merge.")
    _move(ctx, source, target, items)
    _finish(ctx, source, target, items, "order.merge")
    return source, target


