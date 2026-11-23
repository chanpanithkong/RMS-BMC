"use client"

import { Layers, MonitorPlay, RotateCcw, Timer } from "lucide-react"
import { DataTable } from "@/components/rms/data-table"
import Link from "next/link"
import {
  LinkButton,
  Notice,
  Page,
  PageHeader,
  PageTabs,
  Panel,
  Stat,
  StatusBadge,
  useTab,
} from "@/components/rms/kit"
import { api } from "@/lib/api/client"
import { useLiveSync } from "@/lib/api/pos"
import { act, useApi, when } from "@/lib/api/use-api"
import { mmss, ticketsFor, useClock, useRms } from "@/lib/rms/store"
import type { Station } from "@/lib/rms/types"
import { t } from "@/lib/i18n"

const stations: Station[] = ["Hot", "Cold", "Beverage", "Dessert", "Bar"]
const STATION_CODES = ["HOT", "COLD", "BEV", "DESSERT", "BAR"]

export default function KitchenPage() {
  const { orders } = useRms()
  const at = useClock()
  const [tab, setTab] = useTab("live")
  const live = ticketsFor(orders, at)
  // Live tickets of every station, kept current over the WebSocket.
  useLiveSync(STATION_CODES)
  return (
    <Page>
      <PageHeader
        title={t("Kitchen")}
        description={t("Station boards run full-screen. Use this page for supervision, history and timing.")}
        actions={
          <>
            <LinkButton href="/kds">
              <MonitorPlay />
              {t("Station KDS")}</LinkButton>
            <LinkButton href="/kds/expo" variant="outline">
              <Layers />
              {t("Expo screen")}</LinkButton>
            <LinkButton href="/ready-board" variant="outline">
              {t("Ready board")}</LinkButton>
          </>
        }
      />
      <PageTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "live", label: t("Live queue"), count: live.length },
          { value: "history", label: t("History") },
          { value: "timing", label: t("Preparation time") },
        ]}
      />
      {tab === "live" && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {stations.map((s) => {
              const n = live.filter((tk) => tk.station === s)
              const old = n.length ? Math.max(...n.map((tk) => tk.age)) : 0
              return (
                <Stat
                  key={s}
                  label={s}
                  value={n.length}
                  icon={Timer}
                  tone={
                    old >= 1200 ? "danger" : old >= 600 ? "warning" : undefined
                  }
                  hint={n.length ? t("Oldest {0}", { 0: mmss(old) }) : t("Queue clear")}
                />
              )
            })}
          </section>
          <Panel title={t("Queue")}>
            <DataTable
              rows={live.map((tk) => ({
                ...tk,
                id: `${tk.order.id}-${tk.station}`,
              }))}
              exportName="kitchen-queue"
              emptyTitle={t("Queue is clear")}
              columns={[
                { key: "order", header: t("Order"), value: (tk) => tk.order.no },
                { key: "station", header: t("Station") },
                {
                  key: "where",
                  header: t("Where"),
                  value: (tk) =>
                    tk.order.table
                      ? `Table ${tk.order.table}`
                      : (tk.order.pickup ?? "Delivery"),
                },
                {
                  key: "items",
                  header: t("Items"),
                  value: (tk) =>
                    tk.lines.map((l) => `${l.qty}× ${l.name}`).join(", "),
                },
                {
                  key: "age",
                  header: t("Age"),
                  align: "right",
                  value: (tk) => tk.age,
                  render: (tk) => mmss(tk.age),
                },
                {
                  key: "state",
                  header: t("State"),
                  render: (tk) => (
                    <StatusBadge
                      status={
                        tk.age >= 1200
                          ? "Critical"
                          : tk.age >= 600
                            ? "Late"
                            : "On time"
                      }
                      tone={
                        tk.age >= 1200
                          ? "danger"
                          : tk.age >= 600
                            ? "warning"
                            : "success"
                      }
                    />
                  ),
                },
              ]}
            />
          </Panel>
        </>
      )}
      {tab === "history" && <TicketHistory />}
      {tab === "timing" && (
        <Notice tone="info">
          {t("Ticket times by station, with averages and late tickets, are in the report")}{" "}
          <Link className="underline" href="/reports/RPT-15">
            {t("Kitchen preparation time")}</Link>
          .
        </Notice>
      )}
    </Page>
  )
}

interface Done {
  ticket_id: string
  ticket_no: number
  station_code: string
  order_no: string
  order_type: string
  where: string | null
  items: string
  cancelled_items: number
  created_at: string
  bumped_at: string
  prep_seconds: number
  order_open: boolean
}
const STATION_NAME: Record<string, string> = { HOT: "Hot", COLD: "Cold", BEV: "Beverage", DESSERT: "Dessert", BAR: "Bar" }

/** Today's finished (bumped) tickets with preparation time; Recall puts one back on its station screen. */
function TicketHistory() {
  const list = useApi(() => api<Done[]>("GET", "/kitchen/tickets/history"), [], [])
  return (
    <DataTable
      rows={list.data.map((tk) => ({ ...tk, id: tk.ticket_id, station: STATION_NAME[tk.station_code] ?? tk.station_code, prep: mmss(tk.prep_seconds) }))}
      exportName="kitchen-history"
      emptyTitle={list.loading ? t("Loading…") : t("No finished tickets yet today")}
      searchValue={(tk) => `${tk.order_no} ${tk.where ?? ""} ${tk.items}`}
      filters={[{ key: "station", label: t("Station"), options: stations }]}
      columns={[
        { key: "ticket_no", header: t("Ticket"), align: "right" },
        { key: "order_no", header: t("Order") },
        { key: "where", header: t("Table / name"), value: (tk) => tk.where ?? "" },
        { key: "station", header: t("Station") },
        { key: "items", header: t("Items"), render: (tk) => <span>{tk.items}{tk.cancelled_items > 0 && <span className="text-muted-foreground"> · {tk.cancelled_items} {t("cancelled")}</span>}</span> },
        { key: "created_at", header: t("Sent"), value: (tk) => when(tk.created_at) },
        { key: "bumped_at", header: t("Bumped"), value: (tk) => when(tk.bumped_at) },
        { key: "prep", header: t("Time"), align: "right", value: (tk) => tk.prep_seconds, render: (tk) => <span className="tabular">{tk.prep}</span> },
      ]}
      rowActions={(tk) =>
        tk.order_open
          ? [{ label: t("Recall to the screen"), icon: RotateCcw, onClick: () => void act(() => api("POST", `/kitchen/tickets/${tk.ticket_id}/recall`), t("Ticket {0} recalled", { 0: tk.ticket_no }), list.reload) }]
          : []
      }
    />
  )
}
