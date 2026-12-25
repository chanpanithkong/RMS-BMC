"use client"

import { Button } from "@/components/ui/button"
import { t } from "@/lib/i18n"

export interface DemoAccount {
  username: string
  pin: string
  label: string
  home: string
}

/**
 * Demo staff for one-click sign-in. Only in development (`npm run dev`, or Docker with APP_ENV=development);
 * both values are fixed at build time, so other builds don't contain these accounts at all.
 */
const demoAccounts: DemoAccount[] =
  process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_APP_ENV === "development"
    ? [
        { username: "owner", pin: "4821", label: "Restaurant Owner", home: "/" },
        { username: "gm", pin: "5937", label: "General Manager", home: "/" },
        { username: "brmgr", pin: "6174", label: "Branch Manager", home: "/" },
        { username: "supv", pin: "7314", label: "Supervisor", home: "/" },
        { username: "cashier", pin: "2468", label: "Cashier", home: "/pos" },
        { username: "waiter", pin: "8642", label: "Waiter", home: "/pos" },
        { username: "kmgr", pin: "9753", label: "Kitchen Manager", home: "/" },
        { username: "cook", pin: "3691", label: "Chef / Cook", home: "/kds" },
        { username: "acct", pin: "7539", label: "Accountant", home: "/" },
        { username: "invoff", pin: "1593", label: "Inventory Officer", home: "/" },
      ]
    : []

export function QuickLogin({ disabled, onPick }: { disabled: boolean; onPick: (account: DemoAccount) => void }) {
  if (demoAccounts.length === 0) return null
  return (
    <section className="mt-6 grid gap-2 border-t pt-4" aria-labelledby="quick-login">
      <h2 id="quick-login" className="text-sm font-medium">
        {t("Quick login (demo accounts)")}
      </h2>
      <div className="grid grid-cols-2 gap-2">
        {demoAccounts.map((a) => (
          <Button key={a.username} type="button" variant="outline" className="h-10" disabled={disabled} onClick={() => onPick(a)}>
            {t(a.label)}
          </Button>
        ))}
      </div>
    </section>
  )
}
