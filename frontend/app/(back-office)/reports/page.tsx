"use client"

import Link from "next/link"
import { ChevronRight, Download } from "lucide-react"
import { toast } from "sonner"
import { DataTable } from "@/components/rms/data-table"
import { Page, PageHeader, PageTabs, Panel, StatusBadge, useTab } from "@/components/rms/kit"
import { api, download } from "@/lib/api/client"
import { ScheduledReportsTab } from "@/components/rms/operations"
import { can, useSession } from "@/lib/api/session"
import { apiMessage, useApi, when } from "@/lib/api/use-api"
import { reports as described } from "@/lib/rms/reports"
import { t, tv } from "@/lib/i18n"

const groups = ["Sales", "Control", "Finance", "Operations", "Inventory", "Purchasing"]

interface Job {
  id: string
  report_id: string
  params: Record<string, string>
  status: string
  rows: number | null
  error: string | null
  created_at: string
  finished_at: string | null
  download: string | null
}

export default function ReportsPage() {
  const { me } = useSession()
  const [tab, setTab] = useTab("catalogue")
  const catalogue = useApi(() => api<{ id: string; name: string; available: boolean }[]>("GET", "/reports"), [], [])
  const jobs = useApi(() => (can(me, "report.export") ? api<Job[]>("GET", "/report-jobs") : Promise.resolve([])), [tab === "jobs", me?.id], [])
  // Group and one-line purpose come from the SRS catalogue text; names and access come from the server.
  const info = Object.fromEntries(described.map((r) => [r.id, r]))
  const allowed = catalogue.data.filter((r) => r.available)
  const name = (id: string) => catalogue.data.find((r) => r.id === id)?.name ?? id

  return (
    <Page>
      <PageHeader title={t("Reports")} description={t("{0} reports available to your role, all built from posted transactions.", { 0: allowed.length })} />
      <PageTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "catalogue", label: t("Catalogue") },
          { value: "jobs", label: t("Background jobs") },
          { value: "scheduled", label: t("Scheduled") },
        ]}
      />
      {tab === "catalogue" &&
        (allowed.length === 0 ? (
          <p className="text-sm text-muted-foreground">{catalogue.loading ? t("Loading…") : t("Your role has no reports.")}</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[...groups, "Other"].map((g) => {
              const items = allowed.filter((r) => (info[r.id]?.group ?? "Other") === g)
              return items.length === 0 ? null : (
                <Panel key={g} title={tv(g)}>
                  <ul className="-my-1 divide-y">
                    {items.map((r) => (
                      <li key={r.id}>
                        <Link href={`/reports/${r.id}`} className="flex items-center justify-between gap-2 py-2 text-sm hover:text-primary">
                          <span>
                            <span className="font-medium">{tv(r.name)}</span>
                            <span className="block text-xs text-muted-foreground">
                              {r.id}
                              {info[r.id] ? ` · ${tv(info[r.id].purpose)}` : ""}
                            </span>
                          </span>
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )
            })}
          </div>
        ))}
      {tab === "jobs" && (
        <DataTable
          rows={jobs.data.map((j) => ({
            ...j,
            report: `${j.report_id} ${tv(name(j.report_id))}`,
            period: `${j.params.date_from ?? ""} – ${j.params.date_to ?? ""}`,
            started: when(j.created_at),
          }))}
          exportName="report-jobs"
          emptyTitle={can(me, "report.export") ? t("No background jobs. Large reports can be queued from the report page.") : t("Exporting reports needs the export permission.")}
          columns={[
            { key: "report", header: t("Report") },
            { key: "period", header: t("Period") },
            { key: "started", header: t("Started") },
            { key: "rows", header: t("Rows"), align: "right", render: (j) => j.rows ?? "—" },
            { key: "status", header: t("Status"), render: (j) => <StatusBadge status={j.status} tone={j.status === "Failed" ? "danger" : undefined} /> },
            { key: "error", header: t("Problem"), render: (j) => j.error ?? "" },
          ]}
          rowActions={(j) => [
            {
              label: t("Download"),
              icon: Download,
              hidden: () => !j.download,
              onClick: () => void download(`/report-jobs/${j.id}/download`, `${j.report_id}.${j.params.format ?? "csv"}`).catch((e) => toast.error(apiMessage(e))),
            },
          ]}
        />
      )}
      {tab === "scheduled" && <ScheduledReportsTab reports={allowed} />}
    </Page>
  )
}
