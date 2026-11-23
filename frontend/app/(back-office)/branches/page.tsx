"use client"

import * as React from "react"
import { Ban, PackageCheck, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { CrudTable, RecordDialog } from "@/components/rms/crud"
import { DataTable } from "@/components/rms/data-table"
import { confirmAction } from "@/components/rms/dialog-host"
import { Notice, Page, PageHeader, PageTabs, Stat, StatusBadge, useTab } from "@/components/rms/kit"
import { api } from "@/lib/api/client"
import * as inv from "@/lib/api/inventory"
import { can, reloadMe, useSession } from "@/lib/api/session"
import { act, num, save, useApi, when } from "@/lib/api/use-api"
import { usd } from "@/lib/rms/billing"
import { t } from "@/lib/i18n"

interface Branch {
  id: string
  code: string
  name_en: string
  name_km: string | null
  timezone: string
  day_end_time: string
  is_active: boolean
}
interface Transfer {
  id: string
  transfer_no: string
  from_branch_id: string
  from_location_id: string
  to_branch_id: string
  to_location_id: string | null
  status: string
  note: string | null
  dispatched_at: string
  received_at: string | null
  cancel_reason: string | null
  lines: { id: string; ingredient_id: string; qty_dispatched: string; qty_received: string | null; variance_qty: string | null; variance_reason: string | null }[]
}
interface Row {
  branch_id: string
  name: string
  net_sales: string
  orders: number
  average_order_value: string
  covers: number
  discounts: string
  refunds: string
  food_cost_percent: string
  approved_expenses: string
  labour_hours: string
}

const monthStart = () => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString("en-CA")
}

export default function BranchesPage() {
  const { me } = useSession()
  const manage = can(me, "branches.manage")
  const [tab, setTab] = useTab("branches")
  const branches = useApi(() => api<Branch[]>("GET", "/branches"), [], [])
  const [from, setFrom] = React.useState(monthStart())
  const today = new Date().toLocaleDateString("en-CA")
  const compare = useApi(
    () => (can(me, "report.cross_branch") ? api<{ rows: Row[]; total: Record<string, string | number> }>("GET", "/branch-comparison", { query: { date_from: from, date_to: today } }) : Promise.resolve(null)),
    [from, me?.id, tab === "compare"],
    null as { rows: Row[]; total: Record<string, string | number> } | null
  )
  const transfers = useApi(() => (can(me, "inventory.view") ? api<Transfer[]>("GET", "/branch-transfers") : Promise.resolve([] as Transfer[])), [tab === "transfers", me?.id], [])
  // Ingredient names for transfers; only for roles that may see inventory.
  const refs = useApi(async () => (can(me, "inventory.view") ? { ingredients: await inv.ingredients(), units: await inv.units(), locations: await inv.locations() }
    : { ingredients: [], units: [], locations: [] }), [me?.id], {
    ingredients: [] as inv.Ingredient[],
    units: [] as inv.Unit[],
    locations: [] as inv.Location[],
  })
  const devices = useApi(() => api<{ id: string; name: string; kind: string; status: string; last_seen_at: string | null }[]>("GET", "/devices"), [tab === "devices"], [])
  const [dispatch, setDispatch] = React.useState(false)
  const [receiveFor, setReceiveFor] = React.useState<Transfer | null>(null)
  const [newDevice, setNewDevice] = React.useState(false)
  const [token, setToken] = React.useState<string | null>(null)
  const bName = (id: string) => branches.data.find((b) => b.id === id)?.name_en ?? "Other branch"
  const ing = (id: string) => refs.data.ingredients.find((i) => i.id === id)
  const here = me?.current_branch.id

  return (
    <Page>
      <PageHeader title={t("Branches")} description={t("Branch details, consolidated figures, stock sent between branches and registered devices.")} />
      <PageTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "branches", label: t("Branches"), count: branches.data.length },
          { value: "compare", label: t("Comparison") },
          { value: "transfers", label: t("Stock between branches") },
          { value: "devices", label: t("Devices") },
        ]}
      />
      {tab === "branches" && (
        <CrudTable
          noun={t("Branch")}
          rows={branches.data.map((b) => ({ ...b, dayEnd: b.day_end_time.slice(0, 5), status: b.is_active ? "Active" : "Inactive" }))}
          canAdd={manage}
          canEdit={manage}
          description={t("New branches get default kitchen stations and storage locations. You are assigned to the branches you create.")}
          onSave={(v, e) =>
            save(() =>
              e
                ? api("PATCH", `/branches/${e.id}`, {
                    body: { name_en: v.name, name_km: String(v.km ?? "") || null, address: String(v.address ?? "") || null, phone: String(v.phone ?? "") || null, opening_hours: String(v.hours ?? "") || null, day_end_time: v.dayEnd || undefined },
                  })
                : api("POST", "/branches", {
                    body: { code: v.code, name_en: v.name, name_km: String(v.km ?? "") || undefined, address: String(v.address ?? "") || undefined, phone: String(v.phone ?? "") || undefined, opening_hours: String(v.hours ?? "") || undefined, day_end_time: v.dayEnd || undefined },
                  })
            ).then(async () => {
              await reloadMe() // the branch list in the header comes from /auth/me
              branches.reload()
            })
          }
          columns={[
            { key: "code", header: t("Code") },
            { key: "name_en", header: t("Name"), render: (b) => <span className="font-medium">{b.name_en}</span> },
            { key: "name_km", header: t("Khmer"), render: (b) => b.name_km ?? "" },
            { key: "timezone", header: t("Time zone") },
            { key: "dayEnd", header: t("Business day ends") },
            { key: "status", header: t("Status"), render: (b) => <StatusBadge status={b.id === here ? "Current" : b.status} tone={b.id === here ? "info" : undefined} /> },
          ]}
          fields={[
            { name: "code", label: t("Code (can't change later)"), required: true, half: true },
            { name: "phone", label: t("Phone"), type: "tel", half: true },
            { name: "name", label: t("English name"), required: true, half: true },
            { name: "km", label: t("Khmer name"), half: true },
            { name: "address", label: t("Address") },
            { name: "hours", label: t("Opening hours"), half: true, hint: "e.g. 07:00–22:00" },
            { name: "dayEnd", label: t("Business day ends at"), type: "time", half: true, hint: t("Sales after midnight count for the previous day until this time") },
          ]}
          toForm={(b) => ({ code: b.code, name: b.name_en, km: b.name_km ?? "", dayEnd: b.day_end_time.slice(0, 5) })}
        />
      )}
      {tab === "compare" &&
        (!can(me, "report.cross_branch") ? (
          <Notice tone="info">{t("Comparing branches needs the cross-branch reporting permission.")}</Notice>
        ) : (
          <>
            <label className="flex items-center gap-2 text-sm">
              {t("From")}<input type="date" className="rounded-md border px-2 py-1" value={from} onChange={(e) => setFrom(e.target.value)} />
              {t("to today")}</label>
            {compare.data && (
              <section className="grid gap-3 sm:grid-cols-4">
                <Stat label={t("Net sales, all branches")} value={usd(num(compare.data.total.net_sales))} />
                <Stat label={t("Orders")} value={num(compare.data.total.orders)} />
                <Stat label={t("Average order")} value={usd(num(compare.data.total.average_order_value))} />
                <Stat label={t("Food cost")} value={`${num(compare.data.total.food_cost_percent)}%`} />
              </section>
            )}
            <DataTable
              rows={(compare.data?.rows ?? []).map((r) => ({ ...r, id: r.branch_id }))}
              exportName="branch-comparison"
              emptyTitle={t("No branches to compare")}
              columns={[
                { key: "name", header: t("Branch") },
                { key: "net_sales", header: t("Net sales"), align: "right", render: (r) => usd(num(r.net_sales)) },
                { key: "orders", header: t("Orders"), align: "right" },
                { key: "average_order_value", header: t("Avg order"), align: "right", render: (r) => usd(num(r.average_order_value)) },
                { key: "covers", header: t("Covers"), align: "right" },
                { key: "discounts", header: t("Discounts"), align: "right", render: (r) => usd(num(r.discounts)) },
                { key: "refunds", header: t("Refunds"), align: "right", render: (r) => usd(num(r.refunds)) },
                { key: "food_cost_percent", header: t("Food cost"), align: "right", render: (r) => `${num(r.food_cost_percent)}%` },
                { key: "approved_expenses", header: t("Expenses"), align: "right", render: (r) => usd(num(r.approved_expenses)) },
                { key: "labour_hours", header: t("Labour hours"), align: "right", render: (r) => num(r.labour_hours).toFixed(1) },
              ]}
            />
          </>
        ))}
      {tab === "transfers" && (
        <DataTable
          rows={transfers.data.map((tk) => ({
            ...tk,
            direction: tk.from_branch_id === here ? `To ${bName(tk.to_branch_id)}` : `From ${bName(tk.from_branch_id)}`,
            sent: when(tk.dispatched_at),
            items: tk.lines.map((l) => `${ing(l.ingredient_id)?.name_en ?? "?"} ${inv.qty(l.qty_dispatched)}`).join(", "),
            short: tk.lines.some((l) => num(l.variance_qty) > 0),
          }))}
          exportName="branch-transfers"
          emptyTitle={t("No transfers")}
          toolbar={can(me, "inventory.manage") && branches.data.length > 1 && <Button onClick={() => setDispatch(true)}>{t("Send stock")}</Button>}
          columns={[
            { key: "transfer_no", header: t("Transfer") },
            { key: "direction", header: t("Direction") },
            { key: "sent", header: t("Sent") },
            { key: "items", header: t("Items") },
            { key: "status", header: t("Status"), render: (tk) => <StatusBadge status={tk.short ? "Short" : tk.status === "InTransit" ? "In Transit" : tk.status} /> },
          ]}
          rowActions={(tk) => [
            { label: t("Receive"), icon: PackageCheck, hidden: () => tk.to_branch_id !== here || tk.status !== "InTransit" || !can(me, "inventory.manage"), onClick: () => setReceiveFor(tk) },
            {
              label: t("Cancel"),
              icon: X,
              destructive: true,
              hidden: () => tk.from_branch_id !== here || tk.status !== "InTransit" || !can(me, "inventory.manage"),
              onClick: () =>
                confirmAction({
                  title: t("Cancel {0}?", { 0: tk.transfer_no }),
                  effect: t("The stock goes back to the location it was sent from."),
                  requireReason: true,
                  destructive: true,
                  confirmLabel: t("Cancel transfer"),
                  onConfirm: (reason) => void act(() => api("POST", `/branch-transfers/${tk.id}/cancel`, { body: { reason } }), t("{0} cancelled", { 0: tk.transfer_no }), transfers.reload),
                }),
            },
          ]}
        />
      )}
      {tab === "devices" && (
        <DataTable
          rows={devices.data.map((d) => ({ ...d, seen: when(d.last_seen_at) || "Never" }))}
          exportName="devices"
          emptyTitle={t("No registered devices")}
          toolbar={manage && <Button onClick={() => setNewDevice(true)}>{t("Register device")}</Button>}
          columns={[
            { key: "name", header: t("Device") },
            { key: "kind", header: t("Type") },
            { key: "seen", header: t("Last seen") },
            { key: "status", header: t("Status"), render: (d) => <StatusBadge status={d.status} /> },
          ]}
          rowActions={(d) => [
            {
              label: t("Revoke"),
              icon: Ban,
              destructive: true,
              hidden: () => !manage || d.status !== "Active",
              onClick: () =>
                confirmAction({
                  title: t("Revoke {0}?", { 0: d.name }),
                  effect: t("PIN sign-in stops working on that device until it is registered again."),
                  destructive: true,
                  confirmLabel: t("Revoke"),
                  onConfirm: () => void act(() => api("POST", `/devices/${d.id}/revoke`), t("{0} revoked", { 0: d.name }), devices.reload),
                }),
            },
          ]}
        />
      )}
      <RecordDialog
        open={dispatch}
        onOpenChange={setDispatch}
        title={t("Send stock to another branch")}
        description={t("Stock leaves this branch now; the other branch receives it and records any shortage.")}
        fields={[
          { name: "to", label: t("To branch"), type: "select", options: branches.data.filter((b) => b.id !== here && b.is_active).map((b) => b.name_en), required: true, half: true },
          { name: "from", label: t("From location"), type: "select", options: refs.data.locations.filter((l) => l.is_active).map((l) => l.name), required: true, half: true },
          { name: "ingredient", label: t("Ingredient"), type: "select", options: refs.data.ingredients.filter((i) => i.is_active).map((i) => i.name_en), required: true },
          { name: "qty", label: t("Quantity"), type: "number", min: 0.001, required: true, half: true },
          { name: "unit", label: t("Unit"), type: "select", options: refs.data.units.map((u) => u.code), half: true },
          { name: "note", label: t("Note") },
        ]}
        onSubmit={(v) => {
          const i = refs.data.ingredients.find((x) => x.name_en === v.ingredient)!
          return save(() =>
            api("POST", "/branch-transfers", {
              body: {
                to_branch_id: branches.data.find((b) => b.name_en === v.to)!.id,
                from_location_id: refs.data.locations.find((l) => l.name === v.from)!.id,
                note: String(v.note ?? "") || undefined,
                lines: [{ ingredient_id: i.id, quantity: String(v.qty), uom_id: refs.data.units.find((u) => u.code === v.unit)?.id ?? i.stock_uom_id }],
              },
            })
          ).then(transfers.reload)
        }}
      />
      <RecordDialog
        open={!!receiveFor}
        onOpenChange={(o) => !o && setReceiveFor(null)}
        title={t("Receive {0}", { 0: receiveFor?.transfer_no ?? "" })}
        description={t("Quantities are in each ingredient's stock unit. A shortage needs a reason.")}
        fields={[
          { name: "location", label: t("Into location"), type: "select", options: refs.data.locations.filter((l) => l.is_active).map((l) => l.name), required: true },
          ...(receiveFor?.lines ?? []).flatMap((l) => [
            { name: `q_${l.id}`, label: t("{0}: sent {1}", { 0: ing(l.ingredient_id)?.name_en ?? "?", 1: inv.qty(l.qty_dispatched) }), type: "number" as const, min: 0, required: true, half: true },
            { name: `r_${l.id}`, label: t("Reason if short"), half: true },
          ]),
        ]}
        initial={Object.fromEntries((receiveFor?.lines ?? []).map((l) => [`q_${l.id}`, String(num(l.qty_dispatched))]))}
        onSubmit={(v) =>
          save(() =>
            api("POST", `/branch-transfers/${receiveFor!.id}/receive`, {
              body: {
                to_location_id: refs.data.locations.find((l) => l.name === v.location)!.id,
                lines: receiveFor!.lines.map((l) => ({ line_id: l.id, qty_received: String(v[`q_${l.id}`]), variance_reason: String(v[`r_${l.id}`] ?? "") || undefined })),
              },
            })
          ).then(transfers.reload)
        }
      />
      <RecordDialog
        open={newDevice}
        onOpenChange={setNewDevice}
        title={t("Register a device")}
        description={t("The device token is shown once. Enter it on the device to allow PIN sign-in there.")}
        fields={[
          { name: "name", label: t("Name"), required: true, half: true, hint: t("e.g. Front counter POS") },
          { name: "kind", label: t("Type"), type: "select", options: ["POS", "KDS", "PrintAgent", "Web"], required: true, half: true },
        ]}
        onSubmit={(v) =>
          save(() => api<{ device_token: string }>("POST", "/devices", { body: { name: v.name, kind: v.kind } })).then((d) => {
            setToken(d.device_token)
            devices.reload()
          })
        }
      />
      <RecordDialog
        open={!!token}
        onOpenChange={(o) => !o && setToken(null)}
        title={t("Device token")}
        description={t("Copy it now; it can't be shown again.")}
        fields={[{ name: "token", label: t("Token"), disabled: true }]}
        initial={{ token: token ?? "" }}
        submitLabel={t("Copy and close")}
        onSubmit={() => {
          void navigator.clipboard?.writeText(token ?? "").then(() => toast.success(t("Token copied")))
        }}
      />
    </Page>
  )
}
