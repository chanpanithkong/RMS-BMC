"use client"

import * as React from "react"
import { KeyRound, Pencil, Plus, Printer, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { RecordDialog } from "@/components/rms/crud"
import { DataTable } from "@/components/rms/data-table"
import { Panel, StatusBadge } from "@/components/rms/kit"
import { api } from "@/lib/api/client"
import { can, useSession } from "@/lib/api/session"
import { act, save, useApi, when } from "@/lib/api/use-api"
import { t } from "@/lib/i18n"

export interface PrinterRow {
  id: string
  name: string
  connection: "Network" | "Agent"
  host: string | null
  port: number
  paper_width: number
  copies: number
  is_active: boolean
  status: string
  last_error: string | null
  waiting: number
  has_agent_key: boolean
}
interface StationRow {
  id: string
  code: string
  name: string
  warn_minutes: number
  critical_minutes: number
  printer_id: string | null
  print_always: boolean
  screen_seen_at: string | null
  is_active: boolean
}
interface JobRow {
  id: string
  title: string
  kind: string
  printer: string
  status: string
  error: string | null
  created_at: string
}

const NETWORK = "Network", USB = "USB (print agent)"
const NONE = "No printer", OFFLINE = "Only when the screen is off", ALWAYS = "Every ticket"
const YES = "Active", NO = "Inactive"

/** Kitchen stations with their printers, and the printers themselves (FR-CFG-009, FR-CFG-015, FR-KDS-012). */
export function StationsAndPrinters() {
  const { me } = useSession()
  const manage = can(me, "settings.manage") || can(me, "kitchen.manage")
  const { data, reload } = useApi(
    () =>
      Promise.all([api<StationRow[]>("GET", "/kitchen/stations"), api<PrinterRow[]>("GET", "/printers"), api<JobRow[]>("GET", "/print-jobs")]).then(([stations, printers, jobs]) => ({
        stations,
        printers,
        jobs,
      })),
    [],
    { stations: [] as StationRow[], printers: [] as PrinterRow[], jobs: [] as JobRow[] }
  )
  const [station, setStation] = React.useState<StationRow | "new" | null>(null)
  const [printer, setPrinter] = React.useState<PrinterRow | "new" | null>(null)
  const [key, setKey] = React.useState<string | null>(null)
  const printerName = (id: string | null) => data.printers.find((p) => p.id === id)?.name
  const s = station === "new" ? null : station
  const p = printer === "new" ? null : printer
  return (
    <div className="grid gap-4">
      <Panel
        title={t("Kitchen stations")}
        description={t("Menu items are routed to a station. A station's screen turns tickets amber and red after these times.")}
        actions={
          manage && (
            <Button onClick={() => setStation("new")}>
              <Plus />
              {t("Station")}
            </Button>
          )
        }
      >
        <DataTable
          rows={data.stations}
          exportName="stations"
          columns={[
            { key: "code", header: t("Code") },
            { key: "name", header: t("Name") },
            { key: "warn_minutes", header: t("Late after (min)"), align: "right" },
            { key: "critical_minutes", header: t("Critical after (min)"), align: "right" },
            { key: "printer_id", header: t("Printer"), render: (x) => (x.printer_id ? `${printerName(x.printer_id) ?? ""} · ${x.print_always ? t(ALWAYS) : t(OFFLINE)}` : "—") },
            { key: "screen_seen_at", header: t("Screen last seen"), render: (x) => (x.screen_seen_at ? when(x.screen_seen_at) : "—") },
            { key: "is_active", header: t("Status"), render: (x) => <StatusBadge status={x.is_active ? YES : NO} /> },
          ]}
          rowActions={manage ? (x) => [{ label: t("Edit"), icon: Pencil, onClick: () => setStation(x) }] : undefined}
        />
      </Panel>
      <Panel
        title={t("Kitchen printers")}
        description={t("Tickets wait here while a printer is off or out of paper, and print when it works again.")}
        actions={
          manage && (
            <Button onClick={() => setPrinter("new")}>
              <Plus />
              {t("Printer")}
            </Button>
          )
        }
      >
        <DataTable
          rows={data.printers}
          exportName="printers"
          columns={[
            { key: "name", header: t("Name") },
            { key: "connection", header: t("Connection"), render: (x) => (x.connection === "Network" ? `${x.host}:${x.port}` : t(USB)) },
            { key: "paper_width", header: t("Paper"), render: (x) => `${x.paper_width} mm` },
            { key: "copies", header: t("Copies"), align: "right" },
            { key: "waiting", header: t("Waiting"), align: "right" },
            {
              key: "status",
              header: t("Status"),
              render: (x) => (
                <span className="grid gap-0.5">
                  <StatusBadge status={x.status} tone={x.status === "Problem" ? "danger" : x.status === "Ready" ? "success" : "neutral"} />
                  {x.last_error && <span className="text-xs text-danger">{t(x.last_error)}</span>}
                </span>
              ),
            },
          ]}
          rowActions={
            manage
              ? (x) => [
                  { label: t("Print a test page"), icon: Printer, onClick: () => void act(() => api("POST", `/printers/${x.id}/test`), t("Test page sent. Check the printer."), () => setTimeout(reload, 5000)) },
                  { label: t("Edit"), icon: Pencil, onClick: () => setPrinter(x) },
                  {
                    label: t("New agent key"),
                    icon: KeyRound,
                    hidden: () => x.connection !== "Agent",
                    onClick: () => void act(async () => setKey((await api<{ key: string }>("POST", `/printers/${x.id}/agent-key`)).key), undefined, reload),
                  },
                ]
              : undefined
          }
        />
      </Panel>
      <Panel title={t("Latest prints")}>
        <DataTable
          rows={data.jobs}
          exportName="print-jobs"
          columns={[
            { key: "created_at", header: t("Time"), render: (x) => when(x.created_at) },
            { key: "title", header: t("Ticket") },
            { key: "kind", header: t("Type"), render: (x) => t(x.kind) },
            { key: "printer", header: t("Printer") },
            { key: "status", header: t("Status"), render: (x) => <StatusBadge status={x.status} tone={x.status === "Failed" ? "danger" : x.status === "Done" ? "success" : "warning"} /> },
            { key: "error", header: t("Problem"), render: (x) => (x.error ? t(x.error) : "") },
          ]}
          rowActions={
            manage
              ? (x) => [{ label: t("Try again"), icon: RotateCcw, hidden: () => x.status !== "Failed", onClick: () => void act(() => api("POST", `/print-jobs/${x.id}/retry`), t("Queued again"), reload) }]
              : undefined
          }
        />
      </Panel>

      <RecordDialog
        key={`s-${s?.id ?? "new"}`}
        open={station !== null}
        onOpenChange={(o) => !o && setStation(null)}
        title={s ? t("Station {0}", { 0: s.code }) : t("Configure a station")}
        fields={[
          ...(s ? [] : [{ name: "code", label: t("Code (capitals, e.g. GRILL)"), required: true, half: true, validate: (v: unknown) => (/^[A-Z0-9_]{2,20}$/.test(String(v)) ? undefined : t("2–20 capital letters, digits or _")) }]),
          { name: "name", label: t("Name"), required: true, half: true },
          { name: "warn", label: t("Late after (minutes)"), type: "number", min: 1, required: true, half: true },
          { name: "crit", label: t("Critical after (minutes)"), type: "number", min: 2, required: true, half: true },
          { name: "printer", label: t("Printer"), type: "select", options: [NONE, ...data.printers.map((x) => x.name)], half: true },
          { name: "mode", label: t("Print"), type: "select", options: [OFFLINE, ALWAYS], half: true },
        ]}
        initial={{
          name: s?.name ?? "",
          warn: String(s?.warn_minutes ?? 10),
          crit: String(s?.critical_minutes ?? 20),
          printer: printerName(s?.printer_id ?? null) ?? NONE,
          mode: s?.print_always ? ALWAYS : OFFLINE,
        }}
        onSubmit={(v) => {
          const body = {
            name: v.name,
            warn_minutes: Number(v.warn),
            critical_minutes: Number(v.crit),
            printer_id: data.printers.find((x) => x.name === v.printer)?.id ?? null,
            print_always: v.mode === ALWAYS,
          }
          return save(() => (s ? api("PATCH", `/kitchen-stations/${s.id}`, { body }) : api("POST", "/kitchen-stations", { body: { code: v.code, ...body } }))).then(reload)
        }}
      />
      <RecordDialog
        key={`p-${p?.id ?? "new"}`}
        open={printer !== null}
        onOpenChange={(o) => !o && setPrinter(null)}
        title={p ? p.name : t("Add a kitchen printer")}
        description={t("For a USB printer, leave the address empty and run the print agent on the computer it is connected to.")}
        fields={[
          { name: "name", label: t("Name"), required: true, half: true },
          { name: "connection", label: t("Connection"), type: "select", options: [NETWORK, USB], half: true },
          { name: "host", label: t("IP address (network printer)"), half: true },
          { name: "port", label: t("Port"), type: "number", min: 9100, half: true },
          { name: "paper", label: t("Paper width (mm)"), type: "select", options: ["80", "58"], half: true },
          { name: "copies", label: t("Copies"), type: "number", min: 1, half: true },
          { name: "active", label: t("Status"), type: "select", options: [YES, NO], half: true },
        ]}
        initial={{
          name: p?.name ?? "",
          connection: p?.connection === "Agent" ? USB : NETWORK,
          host: p?.host ?? "",
          port: String(p?.port ?? 9100),
          paper: String(p?.paper_width ?? 80),
          copies: String(p?.copies ?? 1),
          active: p && !p.is_active ? NO : YES,
        }}
        onSubmit={(v) => {
          const body = {
            name: v.name,
            connection: v.connection === USB ? "Agent" : "Network",
            host: String(v.host ?? "").trim() || null,
            port: Number(v.port) || 9100,
            paper_width: Number(v.paper),
            copies: Number(v.copies) || 1,
            is_active: v.active !== NO,
          }
          return save(() => (p ? api("PUT", `/printers/${p.id}`, { body }) : api("POST", "/printers", { body }))).then(reload)
        }}
      />
      <Dialog open={key !== null} onOpenChange={(o) => !o && setKey(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Print agent key")}</DialogTitle>
            <DialogDescription>{t("Copy it now: it is shown only once. Save it as print_agent.key next to ops/print_agent.py on the computer with the printer.")}</DialogDescription>
          </DialogHeader>
          <code className="rounded-lg bg-muted p-3 text-sm break-all select-all">{key}</code>
          <DialogFooter>
            <Button onClick={() => setKey(null)}>{t("Done")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
