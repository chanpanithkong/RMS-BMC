"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  CircleDollarSign,
  Eye,
  Printer,
  RotateCcw,
  ShieldCheck,
  Undo2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { RecordDialog } from "@/components/rms/crud"
import { DataTable } from "@/components/rms/data-table"
import { confirmAction } from "@/components/rms/dialog-host"
import {
  MoneyText,
  Notice,
  Page,
  PageHeader,
  PageTabs,
  Stat,
  StatusBadge,
  useTab,
} from "@/components/rms/kit"
import { ReconciliationTab } from "@/components/rms/operations"
import { PaymentDialog } from "@/components/rms/pos-dialogs"
import { printBillDocuments } from "@/lib/rms/print"
import * as billing from "@/lib/api/billing"
import { refreshOrder, report, withApproval } from "@/lib/api/pos"
import { can, useSession } from "@/lib/api/session"
import { khr, usd } from "@/lib/rms/billing"
import { t } from "@/lib/i18n"

const money = (cur: string, v: number) => (cur === "KHR" ? khr(v) : usd(v))

export default function BillingPage() {
  const router = useRouter()
  const { me } = useSession()
  const day = me?.business_date
  const canRefund = can(me, "refunds.request")
  const canDecide = can(me, "refunds.approve")
  const [tab, setTab] = useTab("bills")
  const [pay, setPay] = React.useState<string | null>(null)
  const [refundFor, setRefundFor] = React.useState<billing.PaymentRow | null>(null)
  const [orders, setOrders] = React.useState<billing.OrderRow[]>([])
  const [payments, setPayments] = React.useState<billing.PaymentRow[]>([])
  const [refunds, setRefunds] = React.useState<billing.RefundRow[]>([])

  /** Everything on this page is read from the server for the current business day. */
  const reload = React.useCallback(() => {
    if (!day) return
    Promise.all([billing.listOrders(day), billing.listPayments(day), billing.listRefunds()]).then(([o, p, r]) => {
      setOrders(o)
      setPayments(p)
      setRefunds(r)
    }, report)
  }, [day])
  React.useEffect(reload, [reload])

  const run = (fn: () => Promise<unknown>, done: string) =>
    fn().then(() => {
      toast.success(done)
      reload()
    }, report)

  const confirmed = payments.filter((p) => p.state === "Confirmed")
  const collected = confirmed.reduce((s, p) => s + p.base, 0)
  const receipts = [...new Map(payments.filter((p) => p.receipt !== "—").map((p) => [p.receipt, p])).values()]

  return (
    <Page>
      <PageHeader
        title={t("Bills & payments")}
        description={t("Orders, bills, payments, refunds and receipts are separate records. Finalised records are never edited.{0}", { 0: day ? ` Business day ${day}.` : "" })}
      />
      <PageTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "bills", label: t("Bills"), count: orders.length },
          { value: "payments", label: t("Payments"), count: payments.length },
          { value: "receipts", label: t("Receipts") },
          {
            value: "refunds",
            label: t("Refunds"),
            count: refunds.filter((r) => r.status === "Requested").length,
          },
          { value: "reconciliation", label: t("Reconciliation") },
        ]}
      />
      {tab === "bills" && (
        <DataTable
          rows={orders}
          pageSize={12}
          exportName="bills"
          onRowClick={(o) => router.push(`/orders/${o.id}`)}
          filters={[
            {
              key: "payment",
              label: t("Payment"),
              options: ["Unpaid", "Partially Paid", "Paid"],
            },
          ]}
          columns={[
            {
              key: "no",
              header: t("Order"),
              render: (o) => <span className="font-medium">{o.no}</span>,
            },
            { key: "where", header: t("Table / pickup") },
            { key: "created", header: t("Opened") },
            { key: "status", header: t("Order"), render: (o) => <StatusBadge status={o.status} /> },
            {
              key: "total",
              header: t("Total"),
              align: "right",
              render: (o) => <MoneyText value={o.total} dual />,
            },
            {
              key: "payment",
              header: t("Payment"),
              render: (o) => <StatusBadge status={o.payment} />,
            },
          ]}
          rowActions={(o) => [
            {
              label: t("View order"),
              icon: Eye,
              onClick: () => router.push(`/orders/${o.id}`),
            },
            {
              label: t("Take payment"),
              icon: CircleDollarSign,
              hidden: () => o.payment === "Paid" || o.status !== "Open",
              // The payment dialog works on the order held in the store, so load it first.
              onClick: () => refreshOrder(o.id).then(() => setPay(o.id), report),
            },
          ]}
        />
      )}
      {tab === "payments" && (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <Stat label={t("Collected today")} value={usd(collected)} hint={t("Collections, not sales")} />
            <Stat
              label={t("Pending electronic")}
              value={payments.filter((p) => p.state === "Pending").length}
              tone="warning"
            />
            <Stat label={t("Failed or voided")} value={payments.filter((p) => p.state === "Failed" || p.state === "Voided").length} />
          </section>
          <DataTable
            rows={payments}
            exportName="payments"
            filters={[
              { key: "method", label: t("Method") },
              {
                key: "state",
                label: t("State"),
                options: ["Confirmed", "Pending", "Failed", "Voided"],
              },
            ]}
            columns={[
              { key: "time", header: t("Time") },
              { key: "billNo", header: t("Bill") },
              { key: "method", header: t("Method") },
              {
                key: "tendered",
                header: t("Tendered"),
                align: "right",
                render: (p) => money(p.currency, p.tendered),
              },
              {
                key: "base",
                header: t("Applied (USD)"),
                align: "right",
                render: (p) => usd(p.base),
              },
              {
                key: "change",
                header: t("Change"),
                align: "right",
                render: (p) => (p.change ? money(p.changeCurrency, p.change) : "—"),
              },
              { key: "receipt", header: t("Receipt") },
              {
                key: "state",
                header: t("State"),
                render: (p) => <StatusBadge status={p.state} />,
              },
            ]}
            rowActions={(p) => [
              {
                label: t("Void payment"),
                icon: X,
                destructive: true,
                hidden: () => p.state !== "Confirmed" || p.billStatus === "Paid",
                onClick: () =>
                  confirmAction({
                    title: t("Void this payment?"),
                    effect:
                      t("Only unfinalised payments in the same session can be voided. A reversal record is created."),
                    requireReason: true,
                    destructive: true,
                    confirmLabel: t("Void"),
                    onConfirm: (reason) =>
                      void run(
                        () => withApproval(`Void ${p.method} payment on ${p.billNo}`, (approvalId) => billing.voidPayment(p.id, reason, approvalId)),
                        "Payment voided"
                      ),
                  }),
              },
              {
                label: t("Request refund"),
                icon: RotateCcw,
                hidden: () => p.state !== "Confirmed" || !canRefund,
                onClick: () => setRefundFor(p),
              },
            ]}
          />
        </>
      )}
      {tab === "receipts" && (
        <DataTable
          rows={receipts}
          exportName="receipts"
          emptyTitle={t("No receipts today")}
          columns={[
            { key: "receipt", header: t("Receipt") },
            { key: "billNo", header: t("Bill") },
            { key: "time", header: t("Time") },
            { key: "method", header: t("Last payment") },
          ]}
          rowActions={(p) => [
            {
              label: t("Reprint (COPY)"),
              icon: Printer,
              onClick: () =>
                billing
                  .reprintReceipt(p.billId)
                  .then((r) => printBillDocuments([p.billId]).then(() => toast.success(t("{0} printed, marked {1}", { 0: r.receipt_no, 1: r.label }))))
                  .catch(report),
            },
          ]}
        />
      )}
      {tab === "refunds" && (
        <DataTable
          rows={refunds}
          exportName="refunds"
          emptyTitle={t("No refunds")}
          columns={[
            { key: "refundNo", header: t("Refund") },
            { key: "created", header: t("Requested") },
            { key: "method", header: t("Original payment") },
            {
              key: "amount",
              header: t("Amount"),
              align: "right",
              render: (r) => money(r.currency, r.amount),
            },
            { key: "reason", header: t("Reason") },
            {
              key: "status",
              header: t("Status"),
              render: (r) => <StatusBadge status={r.status} />,
            },
          ]}
          rowActions={(r) => [
            {
              label: t("Approve"),
              icon: ShieldCheck,
              hidden: () => !canDecide || r.status !== "Requested",
              onClick: () =>
                confirmAction({
                  title: t("Approve {0}?", { 0: r.refundNo }),
                  effect: t("{0} goes back by {1}. Approval is recorded under your name.", { 0: money(r.currency, r.amount), 1: r.method }),
                  confirmLabel: t("Approve refund"),
                  onConfirm: () => void run(() => billing.decideRefund(r.id, true), `${r.refundNo} approved`),
                }),
            },
            {
              label: t("Reject"),
              icon: Undo2,
              destructive: true,
              hidden: () => !canDecide || r.status !== "Requested",
              onClick: () =>
                confirmAction({
                  title: t("Reject {0}?", { 0: r.refundNo }),
                  effect: t("The requester is notified."),
                  requireReason: true,
                  destructive: true,
                  confirmLabel: t("Reject"),
                  onConfirm: (note) => void run(() => billing.decideRefund(r.id, false, note), `${r.refundNo} rejected`),
                }),
            },
          ]}
        />
      )}
      {tab === "reconciliation" &&
        (can(me, "payments.reconcile") ? (
          <ReconciliationTab />
        ) : (
          <Notice tone="info">{t("Reconciling payments with bank statements needs the accountant or a manager. GrabFood payouts are reconciled under Delivery.")}</Notice>
        ))}
      <RecordDialog
        open={!!refundFor}
        onOpenChange={(o) => !o && setRefundFor(null)}
        title={t("Request refund")}
        description={refundFor ? t("{0} payment on {1}, {2} applied. A manager approves it.", { 0: refundFor.method, 1: refundFor.billNo, 2: usd(refundFor.base) }) : ""}
        fields={[
          { name: "amount", label: t("Amount (USD)"), type: "number", min: 0.01, required: true },
          { name: "reason", label: t("Reason"), required: true },
        ]}
        initial={{ amount: String(refundFor?.base ?? "") }}
        onSubmit={(v) => {
          const p = refundFor
          if (p) void run(() => billing.requestRefund(p.id, Number(v.amount), String(v.reason)), "Refund requested")
        }}
      />
      {pay && (
        <PaymentDialog
          orderId={pay}
          open
          onClose={() => {
            setPay(null)
            reload()
          }}
        />
      )}
    </Page>
  )
}
