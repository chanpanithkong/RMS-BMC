"use client"

import { BookOpenCheck, ChefHat, Package, ReceiptText, UtensilsCrossed } from "lucide-react"
import { LanguageMenu } from "@/components/rms/language-menu"
import { t } from "@/lib/i18n"

const FEATURES = [
  { icon: ReceiptText, title: "Fast table and counter service", text: "Take orders, split bills and accept US dollars or riel." },
  { icon: ChefHat, title: "Kitchen and bar in step", text: "Every ticket reaches the right station with its notes." },
  { icon: Package, title: "Stock that follows the recipe", text: "Each sale takes its ingredients from stock and warns when they run low." },
  { icon: BookOpenCheck, title: "Clear daily figures", text: "Sales, costs, expenses and cash counts in one place." },
]

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh bg-background lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col overflow-hidden bg-[linear-gradient(150deg,oklch(0.3_0.06_175),oklch(0.22_0.045_195))] p-12 text-white lg:flex">
        <div aria-hidden className="absolute -top-24 -left-24 size-96 rounded-full bg-[oklch(0.6_0.12_165)] opacity-25 blur-3xl" />
        <div aria-hidden className="absolute -right-20 bottom-0 size-80 rounded-full bg-[oklch(0.75_0.13_80)] opacity-20 blur-3xl" />
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgb(255_255_255/0.06)_1px,transparent_0)] [background-size:22px_22px]" />
        <div className="relative flex items-center gap-3">
          <span className="relative grid size-10 place-items-center rounded-xl bg-white/15 ring-1 ring-white/20">
            <UtensilsCrossed className="size-5" />
            <span aria-hidden className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-[oklch(0.28_0.055_180)] bg-[oklch(0.78_0.13_80)]" />
          </span>
          <p className="khmer-safe font-semibold tracking-tight">{t("Restaurant Management System")}</p>
        </div>
        <div className="relative my-auto max-w-lg pt-12">
          <h2 className="khmer-safe text-3xl leading-tight font-semibold tracking-tight">{t("Run the tables, the kitchen and the books from one place.")}</h2>
          <ul className="mt-8 grid gap-5">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <f.icon className="size-4" />
                </span>
                <span>
                  <span className="khmer-safe block text-sm font-medium">{t(f.title)}</span>
                  <span className="khmer-safe block text-sm text-white/70">{t(f.text)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
      <main className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex justify-end">
            <LanguageMenu />
          </div>
          <p className="khmer-safe mb-8 text-lg font-semibold text-primary lg:hidden">{t("Restaurant Management System")}</p>
          {children}
        </div>
      </main>
    </div>
  )
}
