"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Armchair,
  Ban,
  Brush,
  CalendarClock,
  Check,
  ClipboardList,
  Combine,
  Hourglass,
  PencilRuler,
  ReceiptText,
  Soup,
  UserRoundCheck,
  Users,
  Wrench,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { confirmAction } from "@/components/rms/dialog-host"
import { ApiError } from "@/lib/api/client"
import * as pos from "@/lib/api/pos"
import {
  FormRow,
  LinkButton,
  Notice,
  Page,
  PageHeader,
  QuantityStepper,
  SimpleSelect,
  Stat,
  opts,
} from "@/components/rms/kit"
import { initials, minLabel, useClock, useRms } from "@/lib/rms/store"
import type { FloorTable, TableState } from "@/lib/rms/types"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

const stateStyle: Record<
  TableState | "Out of Service",
  { cls: string; icon: typeof Check }
> = {
  Available: {
    cls: "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
    icon: Check,
  },
  Reserved: {
    cls: "border-violet-500 bg-violet-50 text-violet-900 dark:bg-violet-950 dark:text-violet-100",
    icon: CalendarClock,
  },
  Seated: {
    cls: "border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-100",
    icon: Users,
  },
  Ordering: {
    cls: "border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
    icon: ClipboardList,
  },
  Served: {
    cls: "border-teal-500 bg-teal-50 text-teal-900 dark:bg-teal-950 dark:text-teal-100",
    icon: Soup,
  },
  "Awaiting Payment": {
    cls: "border-orange-600 bg-orange-100 text-orange-950 dark:bg-orange-950 dark:text-orange-100",
    icon: ReceiptText,
  },
  Cleaning: {
    cls: "border-slate-400 bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100",
    icon: Brush,
  },
  "Out of Service": {
    cls: "border-zinc-400 border-dashed bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
    icon: Wrench,
  },
}

function TableTile({ tk, onClick }: { tk: FloorTable; onClick: () => void }) {
  const at = useClock()
  const label: TableState | "Out of Service" = tk.outOfService
    ? "Out of Service"
    : tk.state
  const s = stateStyle[label]
  return (
    <button
      onClick={onClick}
      style={{ left: `${tk.x}%`, top: `${tk.y}%` }}
      aria-label={t("Table {0}, {1}", { 0: tk.code, 1: label })}
      className={cn(
        "absolute flex flex-col justify-between border-2 p-1.5 text-left shadow-sm transition-transform hover:scale-[1.03]",
        s.cls,
        tk.shape === "round"
          ? "h-24 w-24 items-center rounded-full text-center"
          : tk.shape === "rect"
            ? "h-24 w-44 rounded-xl"
            : "h-24 w-28 rounded-xl"
      )}
    >
      <span className="flex w-full items-center justify-between gap-1 font-bold">
        <span className={cn(tk.shape === "round" && "mx-auto")}>{tk.code}</span>
        {tk.shape !== "round" && (
          <span className="flex items-center gap-1 text-[11px] font-medium">
            {tk.flagged && <AlertTriangle className="size-3.5 text-danger" />}
            {tk.server && initials(tk.server)}
          </span>
        )}
      </span>
      <span className="text-[11px] leading-tight font-medium">
        <s.icon className="mr-0.5 inline size-3" aria-hidden />
        {label}
      </span>
      <span className="tabular text-[11px]">
        {tk.guests > 0 ? `${tk.guests}/${tk.capacity}` : t("{0} seats", { 0: tk.capacity })}
        {tk.seatedAt !== undefined && ` · ${minLabel(at - tk.seatedAt)}`}
      </span>
    </button>
  )
}

export default function FloorPlanPage() {
  const { tables } = useRms()
  const router = useRouter()
  pos.useLiveSync()
  const areas = [...new Set(tables.map((tk) => tk.area))]
  const [pickedArea, setArea] = React.useState("")
  const area = areas.includes(pickedArea) ? pickedArea : (areas[0] ?? "")
  const [selId, setSelId] = React.useState<string | null>(null)
  const [guests, setGuests] = React.useState(2)
  const [mode, setMode] = React.useState<"main" | "transfer" | "combine">(
    "main"
  )
  const [target, setTarget] = React.useState("")
  const sel = tables.find((tk) => tk.id === selId)
  const close = () => {
    setSelId(null)
    setMode("main")
    setTarget("")
  }

  const active = tables.filter((tk) => !tk.outOfService)
  const occ = active.filter((tk) =>
    ["Seated", "Ordering", "Served", "Awaiting Payment"].includes(tk.state)
  )
  const seats = active.reduce((s, tk) => s + tk.capacity, 0)
  const seated = active.reduce((s, tk) => s + tk.guests, 0)
  const flagged = tables.filter((tk) => tk.flagged)
  const free = tables.filter(
    (tk) => tk.state === "Available" && !tk.outOfService && tk.id !== selId
  )

  /** Run a table action against the API; the server's message is shown if it refuses. */
  const act = (fn: () => Promise<unknown>, done?: string) => {
    close()
    fn().then(() => done && toast.success(done), pos.report)
  }

  const seat = () => {
    if (!sel) return
    const tk = sel
    close()
    const go = (o: { overCapacity?: boolean; overrideReservation?: boolean }) =>
      pos.seatTable(tk.id, guests, o).then(
        (orderId) => {
          toast.success(t("Seated at {0}", { 0: tk.code }))
          router.push(orderId ? `/pos?order=${orderId}` : `/pos?table=${tk.code}&guests=${guests}`)
        },
        (e) => {
          // The backend decides; ask before overriding, then try again.
          if (e instanceof ApiError && e.code === "OVER_CAPACITY")
            confirmAction({
              title: t("Party is larger than this table"),
              effect: t("{0} Seat them anyway?", { 0: e.message }),
              confirmLabel: t("Seat anyway"),
              onConfirm: () => void go({ ...o, overCapacity: true }),
            })
          else if (e instanceof ApiError && e.code === "TABLE_RESERVED_SOON")
            confirmAction({
              title: t("This table is reserved soon"),
              effect: t("{0} Seating a walk-in may delay that reservation.", { 0: e.message }),
              confirmLabel: t("Seat anyway"),
              onConfirm: () => void go({ ...o, overrideReservation: true }),
            })
          else pos.report(e)
        }
      )
    void go({})
  }

  return (
    <Page>
      <PageHeader
        title={t("Floor plan")}
        description={t("Live table status. Select a table to seat guests, transfer, combine or take it out of service.")}
        actions={
          <LinkButton href="/tables/editor" variant="outline">
            <PencilRuler />
            {t("Edit layout")}</LinkButton>
        }
      />
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={t("Table occupancy")}
          value={`${active.length ? Math.round((occ.length / active.length) * 100) : 0}%`}
          icon={Armchair}
          hint={t("{0} of {1} tables", { 0: occ.length, 1: active.length })}
        />
        <Stat
          label={t("Seat occupancy")}
          value={`${seats ? Math.round((seated / seats) * 100) : 0}%`}
          icon={Users}
          hint={t("{0} of {1} seats", { 0: seated, 1: seats })}
        />
        <Stat
          label={t("Awaiting payment")}
          value={tables.filter((tk) => tk.state === "Awaiting Payment").length}
          icon={ReceiptText}
        />
        <Stat
          label={t("Being cleaned")}
          value={tables.filter((tk) => tk.state === "Cleaning").length}
          icon={Hourglass}
        />
      </section>
      {flagged.map((tk) => (
        <Notice key={tk.id} tone="danger">
          <span>
            {t("Table")}{" "}{tk.code} {t("is Available but still linked to an open order.")}{" "}
            {tk.orderId && (
              <Link className="underline" href={`/pos?order=${tk.orderId}`}>
                {t("Open the order to resolve it")}</Link>
            )}
          </span>
        </Notice>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg bg-muted p-1">
          {areas.map((a) => (
            <button
              key={a}
              aria-current={a === area ? "true" : undefined}
              onClick={() => setArea(a)}
              className={cn(
                "rounded-md px-3 py-1 text-sm font-medium",
                a === area ? "bg-background shadow-sm" : "text-muted-foreground"
              )}
            >
              {a}
            </button>
          ))}
        </div>
        <ul
          className="ml-auto flex flex-wrap gap-x-3 gap-y-1 text-xs"
          aria-label={t("Legend")}
        >
          {Object.entries(stateStyle).map(([k, v]) => (
            <li key={k} className="flex items-center gap-1">
              <span
                className={cn(
                  "inline-flex size-4 items-center justify-center rounded border",
                  v.cls
                )}
              >
                <v.icon className="size-2.5" />
              </span>
              {k}
            </li>
          ))}
        </ul>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <div className="relative h-[520px] min-w-[840px] bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:20px_20px]">
          {tables
            .filter((tk) => tk.area === area)
            .map((tk) => (
              <TableTile
                key={tk.id}
                tk={tk}
                onClick={() => {
                  setSelId(tk.id)
                  setGuests(Math.min(2, tk.capacity))
                }}
              />
            ))}
        </div>
      </div>

      <Dialog open={!!sel} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-md">
          {sel && (
            <>
              <DialogHeader>
                <DialogTitle>{t("Table")}{" "}{sel.code}</DialogTitle>
                <DialogDescription>
                  {sel.outOfService ? t("Out of service: {0}", { 0: sel.outOfService }) : t("{0} · {1} · {2} seats{3}{4}", { 0: sel.state, 1: sel.area, 2: sel.capacity, 3: sel.server ? ` · ${sel.server}` : "", 4: sel.group ? ` · group ${sel.group}` : "" })}
                </DialogDescription>
              </DialogHeader>
              {sel.upcoming && (
                <Notice tone="info">{t("Upcoming:")}{" "}{sel.upcoming}</Notice>
              )}
              {mode !== "main" ? (
                <>
                  <FormRow
                    label={
                      mode === "transfer" ? t("Move party to") : t("Combine with")
                    }
                    required
                  >
                    <SimpleSelect
                      aria-label={t("Target table")}
                      value={target}
                      onChange={setTarget}
                      options={opts(...free.map((tk) => tk.code))}
                      placeholder={t("Choose a table…")}
                    />
                  </FormRow>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setMode("main")}>
                      {t("Back")}</Button>
                    <Button
                      disabled={!target}
                      onClick={() => {
                        const to = tables.find((tk) => tk.code === target)
                        if (!to) return
                        if (mode === "transfer") {
                          if (!sel.orderId) return toast.error(t("This table has no open order to move."))
                          act(() => pos.transfer(sel.orderId!, to.id), t("Party moved to {0}", { 0: target }))
                        } else act(() => pos.combineTables([sel.id, to.id]), t("{0} and {1} combined", { 0: sel.code, 1: target }))
                      }}
                    >
                      {mode === "transfer" ? t("Move party") : t("Combine")}
                    </Button>
                  </DialogFooter>
                </>
              ) : sel.outOfService ? (
                <DialogFooter>
                  <Button
                    onClick={() => act(() => pos.returnToService(sel.id), t("Back in service"))}
                  >
                    {t("Return to service")}</Button>
                </DialogFooter>
              ) : (
                <>
                  {(sel.state === "Available" || sel.state === "Reserved") && (
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">{t("Guests")}</span>
                      <QuantityStepper
                        value={guests}
                        onChange={setGuests}
                        min={1}
                        size="lg"
                        label={t("guests")}
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {(sel.state === "Available" ||
                      sel.state === "Reserved") && (
                      <Button className="col-span-2 h-11" onClick={seat}>
                        <UserRoundCheck />
                        {t("Seat and open order")}</Button>
                    )}
                    {[
                      "Seated",
                      "Ordering",
                      "Served",
                      "Awaiting Payment",
                    ].includes(sel.state) && (
                      <>
                        <Button
                          className="col-span-2 h-11"
                          onClick={() =>
                            router.push(
                              sel.orderId
                                ? `/pos?order=${sel.orderId}`
                                : `/pos?table=${sel.code}&guests=${sel.guests}`
                            )
                          }
                        >
                          <ClipboardList />
                          {t("Open order")}</Button>
                        <Button
                          variant="outline"
                          className="h-11"
                          onClick={() => setMode("transfer")}
                        >
                          {t("Transfer party")}</Button>
                        {sel.orderId && sel.state !== "Awaiting Payment" && (
                          <Button
                            variant="outline"
                            className="h-11"
                            onClick={() => act(() => pos.printBill(sel.orderId!), t("Bill printed"))}
                          >
                            {t("Print bill")}</Button>
                        )}
                      </>
                    )}
                    {sel.state === "Cleaning" && (
                      <Button
                        className="col-span-2 h-11"
                        onClick={() => act(() => pos.setTableState(sel.id, "Available"), t("{0} is available", { 0: sel.code }))}
                      >
                        <Check />
                        {t("Cleaning done")}</Button>
                    )}
                    {sel.group ? (
                      <Button
                        variant="outline"
                        className="h-11"
                        onClick={() => act(() => pos.splitGroup(sel.group!), t("Group split"))}
                      >
                        {t("Split group")}</Button>
                    ) : (
                      <Button
                        variant="outline"
                        className="h-11"
                        onClick={() => setMode("combine")}
                      >
                        <Combine />
                        {t("Combine")}</Button>
                    )}
                    {sel.state === "Available" && (
                      <Button
                        variant="destructive"
                        className="h-11"
                        onClick={() => {
                          const { code, id } = sel
                          close()
                          confirmAction({
                            title: t("Take {0} out of service?", { 0: code }),
                            effect:
                              t("It can't be seated until it's returned to service."),
                            reasons: [
                              "Broken furniture",
                              "Maintenance",
                              "Private event",
                            ],
                            destructive: true,
                            confirmLabel: t("Take out of service"),
                            onConfirm: (r) => act(() => pos.outOfService(id, r), t("{0} is out of service", { 0: code })),
                          })
                        }}
                      >
                        <Ban />
                        {t("Out of service")}</Button>
                    )}
                  </div>
                </>
              )}
              <Link
                href="/reservations"
                className="text-center text-xs text-muted-foreground hover:underline"
              >
                {t("View reservations")}</Link>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  )
}
