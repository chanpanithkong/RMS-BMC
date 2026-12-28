"use client"

import * as React from "react"
import { Merge } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FormRow, Notice, QuantityStepper, SimpleSelect } from "@/components/rms/kit"
import { loadOrders, loadTables, mergeOrder, moveItems, report } from "@/lib/api/pos"
import { useRms } from "@/lib/rms/store"
import type { Order } from "@/lib/rms/types"
import { t } from "@/lib/i18n"

/** Split an order, move items to another order or table, or merge another order into this one (FR-ORD-011). */
export function MoveItemsDialog({ order, open, onClose, onDone }: { order: Order | undefined; open: boolean; onClose: () => void; onDone: (target: Order) => void }) {
  return (
    <Dialog open={open && !!order} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">{order && <Body key={order.id} order={order} onClose={onClose} onDone={onDone} />}</DialogContent>
    </Dialog>
  )
}

function Body({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: (target: Order) => void }) {
  const { orders, tables } = useRms()
  const [mode, setMode] = React.useState<"move" | "merge">("move")
  const [qty, setQty] = React.useState<Record<string, number>>({})
  const [to, setTo] = React.useState("new")
  const [from, setFrom] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const lines = order.lines.filter((l) => !l.parentId && l.status !== "Cancelled")
  React.useEffect(() => {
    Promise.all([loadOrders(), loadTables()]).catch(report)
  }, [])
  const others = orders.filter((o) => o.id !== order.id && o.type === order.type && o.channel === "POS" && ["Open", "Draft"].includes(o.status))
  const label = (o: Order) => [o.table ? t("Table {0}", { 0: o.table }) : (o.pickup ?? o.customer), `#${o.no}`].filter(Boolean).join(" · ")
  const picked = lines.filter((l) => qty[l.id])
  const everything = picked.length === lines.length && picked.every((l) => qty[l.id] === l.qty)
  const targets = [
    { value: "new", label: order.table ? t("New order at the same table") : t("New order") },
    ...others.map((o) => ({ value: `order:${o.id}`, label: label(o) })),
    ...(order.type === "DINE_IN" ? tables.filter((x) => x.state === "Available" && !x.outOfService).map((x) => ({ value: `table:${x.id}`, label: t("Free table {0}", { 0: x.code }) })) : []),
  ]
  const submit = async () => {
    setBusy(true)
    try {
      const [kind, id] = to.split(":")
      const target =
        mode === "merge"
          ? await mergeOrder(order.id, from)
          : await moveItems(order.id, picked.map((l) => ({ id: l.id, qty: qty[l.id] })), kind === "order" ? { orderId: id } : kind === "table" ? { tableId: id } : {})
      onClose()
      onDone(target)
    } catch (e) {
      report(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("Split or merge order {0}", { 0: order.no })}</DialogTitle>
        <DialogDescription>{t("Only before payment. Prices and kitchen progress stay the same.")}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-2">
        <Button variant={mode === "move" ? "default" : "outline"} onClick={() => setMode("move")}>{t("Move items")}</Button>
        <Button variant={mode === "merge" ? "default" : "outline"} onClick={() => setMode("merge")}>
          <Merge />
          {t("Merge orders")}
        </Button>
      </div>
      {mode === "move" ? (
        <>
          <ul className="divide-y rounded-lg border">
            {lines.map((l) => (
              <li key={l.id} className="flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-sm">
                <label className="flex min-w-0 items-center gap-3">
                  <Checkbox checked={!!qty[l.id]} onCheckedChange={(on) => setQty((q) => ({ ...q, [l.id]: on ? l.qty : 0 }))} />
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {l.name}
                      {l.variant && ` (${l.variant})`}
                    </span>
                    <span className="block text-xs text-muted-foreground">{t("{0} on this order", { 0: l.qty })}</span>
                  </span>
                </label>
                {!!qty[l.id] && l.qty > 1 && <QuantityStepper value={qty[l.id]} min={1} label={l.name} onChange={(v) => setQty((q) => ({ ...q, [l.id]: Math.min(v, l.qty) }))} />}
              </li>
            ))}
          </ul>
          <FormRow label={t("Move to")} htmlFor="move-to">
            <SimpleSelect id="move-to" value={to} onChange={setTo} options={targets} />
          </FormRow>
          {everything && !to.startsWith("order:") && <Notice tone="warning">{t("Leave at least one item here. To move the whole order, use Move.")}</Notice>}
        </>
      ) : others.length ? (
        <FormRow label={t("Bring all items from")} htmlFor="merge-from">
          <SimpleSelect id="merge-from" value={from} onChange={setFrom} options={others.map((o) => ({ value: o.id, label: label(o) }))} />
        </FormRow>
      ) : (
        <p className="py-4 text-center text-sm text-muted-foreground">{t("There is no other open order to merge.")}</p>
      )}
      {mode === "merge" && from && <Notice tone="info">{t("The other order closes and its table is freed.")}</Notice>}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>{t("Cancel")}</Button>
        <Button disabled={busy || (mode === "merge" ? !from : !picked.length || (everything && !to.startsWith("order:")))} onClick={() => void submit()}>
          {busy ? t("Saving…") : mode === "merge" ? t("Merge orders") : t("Move items")}
        </Button>
      </DialogFooter>
    </>
  )
}
