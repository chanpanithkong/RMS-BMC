"use client"

import * as React from "react"
import { Plus, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RecordDialog } from "@/components/rms/crud"
import { DataTable } from "@/components/rms/data-table"
import { MoneyText, Notice, StatusBadge } from "@/components/rms/kit"
import { api, newIdempotencyKey } from "@/lib/api/client"
import * as rcp from "@/lib/api/recipes"
import { can, useSession } from "@/lib/api/session"
import { num, save, useApi, when } from "@/lib/api/use-api"
import { t } from "@/lib/i18n"

interface Batch {
  id: string
  batch_no: string
  item: string
  unit: string
  expected_quantity: string
  quantity: string
  total_cost: string
  location: string
  expiry_date: string | null
  note: string | null
  produced_at: string
  undone: boolean
}

const qty = (v: unknown, unit: string) => `${Number(num(v).toFixed(3))} ${unit}`

/** Batches of prepared items, e.g. a sauce (FR-RCP-012): ingredients go out of stock and the prepared item comes in. */
export function Production() {
  const { me } = useSession()
  const see = can(me, "inventory.view") || can(me, "kitchen.manage")
  const make = can(me, "inventory.manage") || can(me, "kitchen.manage")
  const { data, loading, reload } = useApi(
    () =>
      Promise.all([see ? api<Batch[]>("GET", "/inventory/production") : [], rcp.listRecipes(), rcp.listIngredients(), rcp.listUnits()]).then(([batches, recipes, ingredients, units]) => ({
        batches,
        recipes: recipes
          .filter((r) => r.ingredient_id && r.active_version_id)
          .map((r) => {
            const ing = ingredients.find((i) => i.id === r.ingredient_id)
            const unit = units.find((u) => u.id === ing?.stock_uom_id)?.code ?? ""
            return { id: r.id, label: `${ing?.name_en ?? r.name} (${qty(r.versions.find((v) => v.id === r.active_version_id)?.yield_qty, unit)})` }
          }),
      })),
    [see],
    { batches: [] as Batch[], recipes: [] as { id: string; label: string }[] }
  )
  const [add, setAdd] = React.useState(false)
  const [undo, setUndo] = React.useState<Batch | null>(null)
  // One key per opened form: pressing Save twice records one batch.
  const key = React.useRef("")
  if (!see) return <Notice tone="info">{t("Your role can't see production batches.")}</Notice>
  return (
    <>
      {!loading && data.recipes.length === 0 && (
        <Notice tone="info">{t("To start, add the prepared item (for example a sauce) as an ingredient in Inventory, then create and publish its recipe here.")}</Notice>
      )}
      <DataTable
        rows={data.batches}
        exportName="production"
        emptyTitle={loading ? t("Loading…") : t("No batches yet")}
        toolbar={
          make && (
            <Button
              disabled={data.recipes.length === 0}
              onClick={() => {
                key.current = newIdempotencyKey()
                setAdd(true)
              }}
            >
              <Plus />
              {t("Record a batch")}
            </Button>
          )
        }
        columns={[
          { key: "batch_no", header: t("Batch") },
          { key: "item", header: t("Prepared item"), render: (b) => <span className="font-medium">{b.item}</span> },
          { key: "quantity", header: t("Made"), align: "right", render: (b) => qty(b.quantity, b.unit) },
          { key: "expected_quantity", header: t("Expected"), align: "right", render: (b) => qty(b.expected_quantity, b.unit) },
          { key: "total_cost", header: t("Cost"), align: "right", render: (b) => <MoneyText value={num(b.total_cost)} /> },
          { key: "location", header: t("Location") },
          { key: "expiry_date", header: t("Use by"), render: (b) => b.expiry_date ?? "—" },
          { key: "produced_at", header: t("Time"), render: (b) => when(b.produced_at) },
          { key: "undone", header: t("Status"), render: (b) => <StatusBadge status={b.undone ? "Undone" : "Posted"} /> },
        ]}
        rowActions={make ? (b) => [{ label: t("Undo batch"), icon: Undo2, destructive: true, hidden: () => b.undone, onClick: () => setUndo(b) }] : undefined}
      />
      <RecordDialog
        open={add}
        onOpenChange={setAdd}
        title={t("Record a batch")}
        description={t("The ingredients of the recipe leave the stock and the prepared item is added.")}
        fields={[
          { name: "recipe", label: t("Prepared item"), type: "select", options: data.recipes.map((r) => r.label), required: true },
          { name: "batches", label: t("Times the recipe was made"), type: "number", min: 0.01, required: true, half: true },
          { name: "quantity", label: t("Really made"), type: "number", hint: t("Empty = as the recipe says"), half: true },
          { name: "expiry", label: t("Use by"), type: "date", half: true },
          { name: "note", label: t("Note"), half: true },
        ]}
        initial={{ batches: "1" }}
        onSubmit={(v) =>
          save(() =>
            api("POST", "/inventory/production", {
              idempotent: key.current,
              body: {
                recipe_id: data.recipes.find((r) => r.label === v.recipe)?.id,
                batches: String(v.batches),
                quantity: v.quantity ? String(v.quantity) : null,
                expiry_date: v.expiry || null,
                note: v.note || null,
              },
            })
          ).then(reload)
        }
      />
      <RecordDialog
        open={undo !== null}
        onOpenChange={(o) => !o && setUndo(null)}
        title={t("Undo batch {0}?", { 0: undo?.batch_no })}
        description={t("The ingredients come back and the prepared item goes out. This isn't possible once it has been used.")}
        fields={[{ name: "reason", label: t("Reason"), required: true }]}
        submitLabel={t("Undo batch")}
        onSubmit={(v) => save(() => api("POST", `/inventory/production/${undo!.id}/undo`, { body: { reason: v.reason } })).then(reload)}
      />
    </>
  )
}
