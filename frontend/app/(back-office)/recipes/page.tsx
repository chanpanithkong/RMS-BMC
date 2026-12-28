"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { Plus } from "lucide-react"
import { DataTable } from "@/components/rms/data-table"
import { Production } from "@/components/rms/production"
import { LinkButton, Notice, Page, PageHeader, PageTabs, StatusBadge, useTab } from "@/components/rms/kit"
import * as rcp from "@/lib/api/recipes"
import { num, useApi } from "@/lib/api/use-api"
import { usd } from "@/lib/rms/billing"
import { t } from "@/lib/i18n"

export default function RecipesPage() {
  const router = useRouter()
  const [tab, setTab] = useTab("recipes")
  const recipes = useApi(rcp.listRecipeRows, [], [])
  const unmapped = useApi(
    async () =>
      (await rcp.unmapped()).map((u) => ({
        id: u.variant_id,
        item: u.item,
        variant: u.variant === "Regular" ? "—" : u.variant,
        sold: num(u.quantity_sold),
        recipeId: u.recipe_id,
        status: u.recipe_id ? "Draft only" : "No recipe",
      })),
    [],
    []
  )
  const costed = recipes.data.filter((r) => r.price !== null)
  const target = costed.find((r) => r.target !== null)?.target ?? null

  return (
    <Page>
      <PageHeader
        title={t("Recipes & food cost")}
        description={t("Published recipe versions can't be edited. Create a new version to change quantities.")}
        actions={
          <LinkButton href="/recipes/new">
            <Plus />
            {t("New recipe")}</LinkButton>
        }
      />
      <PageTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "recipes", label: t("Recipes"), count: recipes.data.length },
          { value: "production", label: t("Production") },
          { value: "cost", label: t("Cost analysis") },
          { value: "unmapped", label: t("Unmapped items"), count: unmapped.data.length },
          { value: "variance", label: t("Theoretical vs actual") },
        ]}
      />
      {tab === "recipes" && (
        <DataTable
          rows={recipes.data}
          exportName="recipes"
          emptyTitle={recipes.loading ? t("Loading…") : t("No recipes yet")}
          onRowClick={(r) => router.push(`/recipes/${r.id}`)}
          filters={[{ key: "status", label: t("Status"), options: ["Draft", "Published", "Scheduled", "Retired"] }]}
          columns={[
            { key: "name", header: t("Recipe"), render: (r) => <span className="font-medium">{r.name}</span> },
            { key: "version", header: t("Version") },
            {
              key: "cost",
              header: t("Cost / portion or batch"),
              align: "right",
              render: (r) => (r.status === "Draft" && !r.cost ? "—" : usd(r.cost)),
            },
            {
              key: "pct",
              header: t("Food cost"),
              align: "right",
              value: (r) => r.pct ?? -1,
              render: (r) => (r.pct === null ? "—" : `${r.pct}%`),
            },
            { key: "updated", header: t("Published") },
            { key: "status", header: t("Status"), render: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      )}
      {tab === "production" && <Production />}
      {tab === "cost" && (
        <>
          <Notice tone="info">
            {target !== null ? t("Items over the {0}% target are flagged. ", { 0: target }) : ""}{t("Costs use current weighted average ingredient costs and the price excluding tax, calculated by the server just now.")}</Notice>
          <DataTable
            rows={costed}
            exportName="cost-analysis"
            emptyTitle={t("No published recipes with a selling price")}
            columns={[
              { key: "name", header: t("Item") },
              { key: "price", header: t("Price excl. tax"), align: "right", render: (r) => usd(r.price ?? 0) },
              { key: "cost", header: t("Recipe cost"), align: "right", render: (r) => usd(r.cost) },
              { key: "pct", header: t("Food cost %"), align: "right", render: (r) => `${r.pct}%` },
              { key: "margin", header: t("Gross margin"), align: "right", render: (r) => usd(r.margin ?? 0) },
              {
                key: "flag",
                header: t("Target"),
                value: (r) => (r.incomplete ? "Missing costs" : r.above ? "Over target" : "On target"),
                render: (r) => (
                  <StatusBadge
                    status={r.incomplete ? "Missing costs" : r.above ? "Over target" : "On target"}
                    tone={r.incomplete ? "warning" : r.above ? "danger" : "success"}
                  />
                ),
              },
            ]}
          />
        </>
      )}
      {tab === "unmapped" && (
        <>
          <Notice tone="warning">
            {t("These items sold in the last 30 days without a recipe in effect, so no ingredients were consumed for them.")}</Notice>
          <DataTable
            rows={unmapped.data}
            exportName="unmapped-items"
            emptyTitle={t("Every item sold has a recipe")}
            onRowClick={(r) => router.push(r.recipeId ? `/recipes/${r.recipeId}` : `/recipes/new?variant=${r.id}`)}
            columns={[
              { key: "item", header: t("Item") },
              { key: "variant", header: t("Variant") },
              { key: "sold", header: t("Sold (30 days)"), align: "right" },
              { key: "status", header: t("Status"), render: (r) => <StatusBadge status={r.status} /> },
            ]}
          />
        </>
      )}
      {tab === "variance" && (
        <Notice tone="info">
          {t("Theoretical against actual usage is in the report")}{" "}
          <Link className="underline" href="/reports/RPT-16">
            {t("Ingredient consumption and variance")}</Link>
          .
        </Notice>
      )}
    </Page>
  )
}
