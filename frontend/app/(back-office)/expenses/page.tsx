"use client"

import * as React from "react"
import { Check, CircleDollarSign, Paperclip, Send, Undo2, Upload, X } from "lucide-react"
import { toast } from "sonner"
import { CrudTable, RecordDialog } from "@/components/rms/crud"
import { DataTable } from "@/components/rms/data-table"
import { confirmAction } from "@/components/rms/dialog-host"
import { Page, PageHeader, PageTabs, Stat, StatusBadge, useTab } from "@/components/rms/kit"
import { api, download } from "@/lib/api/client"
import { RecurringExpensesTab } from "@/components/rms/operations"
import { can, useSession } from "@/lib/api/session"
import { act, apiMessage, num, save, useApi } from "@/lib/api/use-api"
import { khr, usd } from "@/lib/rms/billing"
import { t } from "@/lib/i18n"

interface Expense {
  id: string
  expense_no: string
  category_id: string
  expense_date: string
  description: string
  amount: string
  currency: "USD" | "KHR"
  amount_base: string
  payee: string
  status: string
  submitted_by: string | null
  approved_by: string | null
  decision_reason: string | null
  payment_method: string | null
  paid_at: string | null
  payment_ref: string | null
  attachments: { id: string; filename: string; content_type: string; size_bytes: number }[]
}
interface Category {
  id: string
  name_en: string
  name_km: string | null
  attachment_required: boolean
  is_active: boolean
}

const METHODS: Record<string, string> = { "Cash drawer": "CASH_DRAWER", "Bank transfer": "BANK_TRANSFER", KHQR: "KHQR", Card: "CARD", Other: "OTHER" }
const METHOD_LABEL = Object.fromEntries(Object.entries(METHODS).map(([k, v]) => [v, k]))
const monthStart = () => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString("en-CA")
}

export default function ExpensesPage() {
  const { me } = useSession()
  const [tab, setTab] = useTab("all")
  const list = useApi(async () => (await api<{ data: Expense[] }>("GET", "/expenses", { query: { page_size: 200 } })).data, [], [])
  const cats = useApi(() => api<Category[]>("GET", "/expense-categories"), [], [])
  const [from, setFrom] = React.useState(monthStart())
  const today = new Date().toLocaleDateString("en-CA")
  const summary = useApi(
    () =>
      api<{ period: string; category: string; payment_method: string | null; total_base: string; count: number }[]>("GET", "/expenses/summary", {
        query: { date_from: from, date_to: today, period: "month" },
      }),
    [from, tab === "summary"],
    []
  )
  const [pay, setPay] = React.useState<Expense | null>(null)
  const fileFor = React.useRef<Expense | null>(null)
  const fileInput = React.useRef<HTMLInputElement>(null)
  const catName = (id: string) => cats.data.find((c) => c.id === id)?.name_en ?? ""
  const reload = () => list.reload()

  const rows = list.data.map((e) => ({
    ...e,
    category: catName(e.category_id),
    amt: num(e.amount),
    base: num(e.amount_base),
    method: e.payment_method ? (METHOD_LABEL[e.payment_method] ?? e.payment_method) : "—",
    files: e.attachments.length,
  }))
  const pending = rows.filter((e) => e.status === "Submitted")
  const month = rows.filter((e) => e.expense_date >= monthStart() && ["Approved", "Paid"].includes(e.status))

  const upload = async (file: File) => {
    const e = fileFor.current
    if (!e) return
    const form = new FormData()
    form.append("file", file)
    try {
      await api("POST", `/expenses/${e.id}/attachments`, { body: form })
      toast.success(t("{0} attached to {1}", { 0: file.name, 1: e.expense_no }))
      reload()
    } catch (err) {
      toast.error(apiMessage(err))
    }
  }

  const table = (data: typeof rows) => (
    <CrudTable
      noun={t("Expense")}
      addLabel="Record expense"
      rows={data}
      canEdit={false}
      canAdd={tab === "all" && can(me, "expenses.create")}
      description={t("Saved as a draft. Submit it for approval when the receipt is attached.")}
      onSave={(v) =>
        save(() =>
          api("POST", "/expenses", {
            body: {
              category_id: cats.data.find((c) => c.name_en === v.category)!.id,
              expense_date: String(v.date),
              description: String(v.description),
              amount: String(v.amount),
              currency: v.currency || "USD",
              payee: String(v.payee),
            },
          })
        ).then(reload)
      }
      filters={[
        { key: "category", label: t("Category"), options: cats.data.map((c) => c.name_en) },
        { key: "status", label: t("Status"), options: ["Draft", "Submitted", "Approved", "Rejected", "Paid", "Reversed"] },
      ]}
      columns={[
        { key: "expense_no", header: t("Expense") },
        { key: "expense_date", header: t("Date") },
        { key: "category", header: t("Category") },
        { key: "description", header: t("Description") },
        { key: "payee", header: t("Payee") },
        { key: "amt", header: t("Amount"), align: "right", render: (e) => (e.currency === "KHR" ? khr(e.amt) : usd(e.amt)) },
        { key: "method", header: t("Paid by") },
        { key: "files", header: t("Files"), align: "right" },
        { key: "status", header: t("Status"), render: (e) => <StatusBadge status={e.status} /> },
      ]}
      fields={[
        { name: "date", label: t("Date"), type: "date", required: true, half: true },
        { name: "category", label: t("Category"), type: "select", options: cats.data.filter((c) => c.is_active).map((c) => c.name_en), required: true, half: true },
        { name: "description", label: t("Description"), required: true },
        { name: "payee", label: t("Payee"), required: true },
        { name: "amount", label: t("Amount"), type: "number", min: 0.01, required: true, half: true },
        { name: "currency", label: t("Currency"), type: "select", options: ["USD", "KHR"], required: true, half: true },
      ]}
      extraActions={(e) => [
        {
          label: t("Attach receipt"),
          icon: Upload,
          hidden: () => !["Draft", "Submitted"].includes(e.status) || !can(me, "expenses.create"),
          onClick: () => {
            fileFor.current = e
            fileInput.current?.click()
          },
        },
        ...e.attachments.map((a) => ({
          label: t("Open {0}", { 0: a.filename }),
          icon: Paperclip,
          onClick: () => void download(`/expenses/${e.id}/attachments/${a.id}`, a.filename).catch((err) => toast.error(apiMessage(err))),
        })),
        {
          label: t("Submit for approval"),
          icon: Send,
          hidden: () => e.status !== "Draft",
          onClick: () => void act(() => api("POST", `/expenses/${e.id}/submit`), t("{0} submitted", { 0: e.expense_no }), reload),
        },
        {
          label: t("Approve"),
          icon: Check,
          hidden: () => e.status !== "Submitted" || !can(me, "expenses.approve"),
          onClick: () => void act(() => api("POST", `/expenses/${e.id}/decision`, { body: { approve: true } }), t("{0} approved", { 0: e.expense_no }), reload),
        },
        {
          label: t("Reject"),
          icon: X,
          destructive: true,
          hidden: () => e.status !== "Submitted" || !can(me, "expenses.approve"),
          onClick: () =>
            confirmAction({
              title: t("Reject {0}?", { 0: e.expense_no }),
              effect: t("The submitter sees the reason."),
              requireReason: true,
              destructive: true,
              confirmLabel: t("Reject"),
              onConfirm: (reason) => void act(() => api("POST", `/expenses/${e.id}/decision`, { body: { approve: false, reason } }), t("{0} rejected", { 0: e.expense_no }), reload),
            }),
        },
        { label: t("Record payment"), icon: CircleDollarSign, hidden: () => e.status !== "Approved" || !can(me, "expenses.pay"), onClick: () => setPay(e) },
        {
          label: t("Reverse"),
          icon: Undo2,
          destructive: true,
          hidden: () => e.status !== "Paid" || !can(me, "expenses.approve"),
          onClick: () =>
            confirmAction({
              title: t("Reverse {0}?", { 0: e.expense_no }),
              effect: t("The original stays on record and a reversing entry is added."),
              requireReason: true,
              destructive: true,
              confirmLabel: t("Reverse"),
              onConfirm: (reason) => void act(() => api("POST", `/expenses/${e.id}/reverse`, { body: { reason } }), t("{0} reversed", { 0: e.expense_no }), reload),
            }),
        },
      ]}
    />
  )

  return (
    <Page>
      <PageHeader title={t("Expenses")} description={t("Operating costs with receipts. Above your limit, someone else approves. Cash-drawer payments come out of your open cashier session.")} />
      <section className="grid gap-3 sm:grid-cols-3">
        <Stat label={t("Approved this month")} value={usd(month.reduce((s, e) => s + e.base, 0))} hint={t("{0} expenses", { 0: month.length })} />
        <Stat label={t("Waiting for approval")} value={pending.length} tone={pending.length ? "warning" : undefined} />
        <Stat label={t("Approved, not paid")} value={rows.filter((e) => e.status === "Approved").length} />
      </section>
      <PageTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "all", label: t("All expenses"), count: rows.length },
          { value: "approvals", label: t("Approvals"), count: pending.length },
          { value: "summary", label: t("Summary") },
          { value: "categories", label: t("Categories") },
          { value: "recurring", label: t("Recurring") },
        ]}
      />
      {tab === "all" && table(rows)}
      {tab === "approvals" && table(pending)}
      {tab === "summary" && (
        <>
          <label className="flex items-center gap-2 text-sm">
            {t("From")}<input type="date" className="rounded-md border px-2 py-1" value={from} onChange={(e) => setFrom(e.target.value)} />
            {t("to today")}</label>
          <DataTable
            rows={summary.data.map((r, i) => ({ ...r, id: String(i), method: r.payment_method ? (METHOD_LABEL[r.payment_method] ?? r.payment_method) : "Not paid yet", total: num(r.total_base) }))}
            exportName="expense-summary"
            emptyTitle={t("No approved expenses in this period")}
            columns={[
              { key: "period", header: t("Month") },
              { key: "category", header: t("Category") },
              { key: "method", header: t("Paid by") },
              { key: "count", header: t("Count"), align: "right" },
              { key: "total", header: t("Total (USD)"), align: "right", render: (r) => usd(r.total) },
            ]}
          />
        </>
      )}
      {tab === "categories" && (
        <CrudTable
          noun={t("Category")}
          rows={cats.data.map((c) => ({ ...c, receipt: c.attachment_required ? "Required" : "Optional" }))}
          canEdit={false}
          canAdd={can(me, "settings.manage")}
          onSave={(v) =>
            save(() => api("POST", "/expense-categories", { body: { name_en: v.name, name_km: String(v.km ?? "") || undefined, attachment_required: Boolean(v.receipt) } })).then(
              cats.reload
            )
          }
          columns={[
            { key: "name_en", header: t("Category") },
            { key: "name_km", header: t("Khmer"), render: (c) => c.name_km ?? "" },
            { key: "receipt", header: t("Receipt") },
            { key: "is_active", header: t("Status"), value: (c) => (c.is_active ? "Active" : "Inactive"), render: (c) => <StatusBadge status={c.is_active ? "Active" : "Inactive"} /> },
          ]}
          fields={[
            { name: "name", label: t("English name"), required: true, half: true },
            { name: "km", label: t("Khmer name"), half: true },
            { name: "receipt", label: t("A receipt must be attached"), type: "switch" },
          ]}
        />
      )}
      {tab === "recurring" && <RecurringExpensesTab categories={cats.data.filter((c) => c.is_active).map((c) => ({ id: c.id, name: c.name_en }))} onGenerated={reload} />}
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void upload(f)
          e.target.value = ""
        }}
      />
      <RecordDialog
        open={!!pay}
        onOpenChange={(o) => !o && setPay(null)}
        title={t("Pay {0}", { 0: pay?.expense_no ?? "" })}
        description={pay ? `${pay.payee}: ${pay.currency === "KHR" ? khr(num(pay.amount)) : usd(num(pay.amount))}` : undefined}
        fields={[
          { name: "method", label: t("Paid by"), type: "select", options: Object.keys(METHODS), required: true, half: true },
          { name: "ref", label: t("Reference"), half: true },
        ]}
        initial={{ method: "Bank transfer" }}
        onSubmit={(v) =>
          save(() => api("POST", `/expenses/${pay!.id}/pay`, { body: { method: METHODS[String(v.method)], reference: String(v.ref ?? "") || undefined } })).then(reload)
        }
      />
    </Page>
  )
}
