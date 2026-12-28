"use client"

import * as React from "react"
import { useParams, useRouter } from "next/navigation"
import { BellRing, CircleDollarSign, Merge, Monitor, ReceiptText, Undo2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { EmptyState, KV, LinkButton, MoneyText, Page, PageHeader, Panel, StatusBadge } from "@/components/rms/kit"
import { MoveItemsDialog } from "@/components/rms/move-items-dialog"
import { PaymentDialog } from "@/components/rms/pos-dialogs"
import { api } from "@/lib/api/client"
import { refreshOrder, serveAll } from "@/lib/api/pos"
import { can, useSession } from "@/lib/api/session"
import { act, apiMessage, num, useApi, when } from "@/lib/api/use-api"
import { calcBill, khr, kitchenStatus, lineGross, paymentStatus, toKhr, usd } from "@/lib/rms/billing"
import { useRms } from "@/lib/rms/store"
import { t } from "@/lib/i18n"

const EVENT: Record<string, string> = {
  created: "Order created",
  item_added: "Item added",
  item_updated: "Item changed",
  item_cancelled: "Item cancelled",
  item_status: "Kitchen status changed",
  sent: "Sent to kitchen",
  ticket_bumped: "Ticket bumped",
  ticket_recalled: "Ticket recalled",
  served: "Served",
  transferred: "Moved to another table",
  items_moved_out: "Items moved to another order",
  items_moved_in: "Items added from another order",
  discount_applied: "Discount applied",
  promotions_changed: "Promotions updated",
  customer_attached: "Customer attached",
  loyalty_redeemed: "Loyalty points redeemed",
  qr_items_added: "Items added by QR",
  bill_printed: "Bill printed",
  billed: "Bill created",
  payment: "Payment recorded",
  refund: "Refund",
  completed: "Completed",
  cancelled: "Order cancelled",
}

interface Bill {
  id: string
  bill_no: string
  status: string
  total: string
  paid_total: string
  balance: string
  receipt_no: string | null
  split_index: number
  split_count: number
}

async function load(id: string) {
  const [, bills, events] = await Promise.all([
    refreshOrder(id),
    api<Bill[]>("GET", `/orders/${id}/bills`).catch(() => []),
    api<{ id: string; event_type: string; data: Record<string, unknown> | null; occurred_at: string }[]>("GET", `/orders/${id}/timeline`).catch(() => []),
  ])
  return { bills, events }
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { orders } = useRms()
  const { me } = useSession()
  const router = useRouter()
  const [move, setMove] = React.useState(false)
  const [pay, setPay] = React.useState(false)
  const { data, loading, reload } = useApi(() => load(id).catch(() => null), [id], null)
  const o = orders.find((x) => x.id === id)
  if (loading) return <Page><PageHeader title={t("Order")} description={t("Loading…")} /></Page>
  if (!o || !data)
    return (
      <Page>
        <EmptyState title={t("Order not found")} description={t("It may belong to another branch.")} action={<LinkButton href="/orders">{t("Back to orders")}</LinkButton>} />
      </Page>
    )
  const tk = calcBill(o)
  const closed = o.status === "Completed" || o.status === "Cancelled"
  return (
    <Page>
      <PageHeader
        title={t("Order {0}", { 0: o.no })}
        description={`${o.type.replace("_", " ").toLowerCase()} · ${o.channel} · ${o.table ? `Table ${o.table}` : (o.pickup ?? o.customer ?? "")}${o.guests ? ` · ${o.guests} guest(s)` : ""} · ${o.business}`}
        actions={
          <>
            {!closed && (
              <LinkButton href={`/pos?order=${o.id}`} variant="outline">
                <Monitor />
                {t("Open in POS")}</LinkButton>
            )}
            {!closed && o.lines.some((l) => l.status === "Ready") && (
              <Button variant="outline" onClick={() => void act(() => serveAll(o.id), t("Ready items handed over"), reload)}>
                <BellRing />
                {t("Mark")}{" "}{o.type === "DINE_IN" ? t("served") : t("collected")}
              </Button>
            )}
            {!closed && o.channel === "POS" && o.type !== "DELIVERY" && tk.paid === 0 && can(me, "orders.transfer") && (
              <Button variant="outline" onClick={() => setMove(true)}>
                <Merge />
                {t("Split or merge")}</Button>
            )}
            {!closed && tk.balance > 0 && (
              <Button onClick={() => setPay(true)}>
                <CircleDollarSign />
                {t("Take payment")}</Button>
            )}
            {tk.paid > 0 && (
              <LinkButton href="/billing?tab=payments" variant="outline">
                <Undo2 />
                {t("Refund from payments")}</LinkButton>
            )}
          </>
        }
      />
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="flex items-center gap-1.5">
          {t("Order")}{" "}<StatusBadge status={o.held ? "Held" : o.status} />
        </span>
        <span className="flex items-center gap-1.5">
          {t("Kitchen")}{" "}<StatusBadge status={kitchenStatus(o)} tone={kitchenStatus(o) === "In Progress" ? "info" : kitchenStatus(o) === "Not Sent" ? "neutral" : "success"} />
        </span>
        <span className="flex items-center gap-1.5">
          {t("Payment")}{" "}<StatusBadge status={paymentStatus(o)} />
        </span>
      </div>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <Panel title={t("Items")} className="lg:col-span-2">
          <ul className="divide-y">
            {o.lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className={l.status === "Cancelled" ? "line-through opacity-60" : "font-medium"}>
                    {l.qty} × {l.name}
                    {l.variant && ` (${l.variant})`} <span className="font-normal text-muted-foreground">{l.km}</span>
                  </p>
                  {l.modifiers.length > 0 && (
                    <p className="text-xs text-muted-foreground">{l.modifiers.map((m) => (m.delta ? `${m.name} +${usd(m.delta)}` : m.name)).join(", ")}</p>
                  )}
                  {l.note && <p className={l.allergy ? "text-xs font-semibold text-danger" : "text-xs text-warning"}>{l.note}</p>}
                  {l.voidReason && (
                    <p className="text-xs text-danger">
                      {l.voidType}: {l.voidReason}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">{l.station === "None" ? t("No kitchen routing") : t("{0} station", { 0: l.station })}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="tabular font-medium">{usd(lineGross(l))}</span>
                  <StatusBadge status={l.status} />
                </div>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="grid gap-4">
          <Panel title={t("Totals")}>
            <KV
              className="tabular"
              items={[
                ["Gross", usd(tk.gross)],
                ["Discounts", `−${usd(tk.itemDiscounts + tk.orderDiscount)}`],
                ["Subtotal", usd(tk.subtotal)],
                ["Service charge", usd(tk.service)],
                ["Tax", usd(tk.tax)],
                ...(tk.deliveryFee ? [["Delivery fee", usd(tk.deliveryFee)] as [string, string]] : []),
                ["Total", <MoneyText key="t" value={tk.total} className="font-bold" />],
                ["Total KHR", khr(toKhr(tk.total))],
                ["Paid", usd(tk.paid)],
                ["Balance", <span key="b" className="font-bold">{usd(tk.balance)}</span>],
              ]}
            />
            <p className="mt-2 text-xs text-muted-foreground">{t("Calculated by the server from the configured tax and service rules.")}</p>
          </Panel>
          {data.bills.length > 0 && (
            <Panel title={t("Bills")}>
              <ul className="divide-y text-sm">
                {data.bills.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span>
                      {b.bill_no}
                      {b.split_count > 1 && ` (${b.split_index}/${b.split_count})`}
                      {b.receipt_no && <span className="block text-xs text-muted-foreground">{t("Receipt")}{" "}{b.receipt_no}</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      <MoneyText value={num(b.total)} />
                      <StatusBadge status={b.status} />
                      {b.receipt_no && (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t("Reprint {0}", { 0: b.receipt_no })}
                          onClick={() =>
                            api<{ receipt_no: string; label: string }>("POST", `/bills/${b.id}/receipt/reprint`).then(
                              (r) => toast.success(t("{0} reprint queued, marked {1}", { 0: r.receipt_no, 1: r.label })),
                              (e) => toast.error(apiMessage(e))
                            )
                          }
                        >
                          <ReceiptText />
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title={t("Timeline")}>
            {data.events.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("No events recorded.")}</p>
            ) : (
              <ol className="relative space-y-3 border-l pl-4 text-sm">
                {[...data.events].reverse().map((e) => (
                  <li key={e.id}>
                    <span className="absolute -left-1 mt-1.5 size-2 rounded-full bg-primary" />
                    <p className="font-medium">{EVENT[e.event_type] ?? e.event_type}</p>
                    <p className="text-xs text-muted-foreground">{when(e.occurred_at)}</p>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
      </div>
      <MoveItemsDialog
        order={o}
        open={move}
        onClose={() => setMove(false)}
        onDone={(target) => {
          toast.success(t("Now showing order {0}", { 0: target.no }))
          if (target.id === o.id) reload()
          else router.push(`/orders/${target.id}`)
        }}
      />
      <PaymentDialog
        orderId={o.id}
        open={pay}
        onClose={() => {
          setPay(false)
          reload()
        }}
      />
    </Page>
  )
}
