"use client"

import { useRouter } from "next/navigation"
import { Ban, Check, Eye } from "lucide-react"
import { CrudTable } from "@/components/rms/crud"
import { Page, PageHeader, StatusBadge } from "@/components/rms/kit"
import * as pur from "@/lib/api/purchasing"
import { can, useSession } from "@/lib/api/session"
import { act, save, useApi } from "@/lib/api/use-api"
import { t } from "@/lib/i18n"

export default function SuppliersPage() {
  const router = useRouter()
  const { me } = useSession()
  const manage = can(me, "suppliers.manage")
  const list = useApi(pur.suppliers, [], [])
  const rows = list.data.map((s) => ({ ...s, shared: s.branch_ids.length ? "This branch" : "All branches" }))

  return (
    <Page>
      <PageHeader title={t("Suppliers")} description={t("Supplier records, contacts and payment terms. Purchase history is on each supplier's page.")} />
      <CrudTable
        noun={t("Supplier")}
        rows={rows}
        canAdd={manage}
        canEdit={manage}
        onRowClick={(s) => router.push(`/suppliers/${s.id}`)}
        onSave={(v, e) =>
          save(() =>
            pur.saveSupplier(
              {
                ...(e ? {} : { name: v.name, currency: v.currency || "USD" }),
                contact_person: v.contact,
                phone: v.phone,
                email: String(v.email ?? "") || null,
                address: String(v.address ?? "") || null,
                tax_id: String(v.tin ?? "") || null,
                payment_terms: v.terms || "Net 30",
              },
              e?.id
            )
          ).then(list.reload)
        }
        filters={[{ key: "status", label: t("Status"), options: ["Active", "Inactive"] }]}
        columns={[
          { key: "name", header: t("Supplier"), render: (s) => <span className="font-medium">{s.name}</span> },
          { key: "contact_person", header: t("Contact") },
          { key: "phone", header: t("Phone") },
          { key: "payment_terms", header: t("Terms") },
          { key: "currency", header: t("Currency") },
          { key: "shared", header: t("Used by") },
          { key: "status", header: t("Status"), render: (s) => <StatusBadge status={s.status} /> },
        ]}
        fields={[
          { name: "name", label: t("Supplier name (can't change later)"), required: true },
          { name: "contact", label: t("Contact person"), required: true, half: true },
          { name: "phone", label: t("Phone"), type: "tel", required: true, half: true },
          { name: "email", label: t("Email"), type: "email", half: true },
          { name: "tin", label: t("Tax ID"), half: true },
          { name: "address", label: t("Address") },
          { name: "terms", label: t("Payment terms"), half: true, hint: t("e.g. Net 30, COD") },
          { name: "currency", label: t("Currency"), type: "select", options: ["USD", "KHR"], half: true },
        ]}
        toForm={(s) => ({
          name: s.name,
          contact: s.contact_person,
          phone: s.phone,
          email: s.email ?? "",
          tin: s.tax_id ?? "",
          address: s.address ?? "",
          terms: s.payment_terms,
          currency: s.currency,
        })}
        extraActions={(s) => [
          { label: t("Open"), icon: Eye, onClick: () => router.push(`/suppliers/${s.id}`) },
          ...(manage
            ? [
                s.status === "Active"
                  ? {
                      label: t("Deactivate"),
                      icon: Ban,
                      destructive: true,
                      onClick: () => void act(() => pur.saveSupplier({ status: "Inactive" }, s.id), t("{0} deactivated", { 0: s.name }), list.reload),
                    }
                  : { label: t("Activate"), icon: Check, onClick: () => void act(() => pur.saveSupplier({ status: "Active" }, s.id), t("{0} activated", { 0: s.name }), list.reload) },
              ]
            : []),
        ]}
      />
    </Page>
  )
}
