"use client"

import { Check, ChevronDown, Languages } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { setLanguage, t, type Lang } from "@/lib/i18n"
import { useRms } from "@/lib/rms/store"
import { cn } from "@/lib/utils"

const LANGUAGES: { code: Lang; name: string }[] = [
  { code: "en", name: "English" },
  { code: "km", name: "ខ្មែរ" },
]

/** Every language names itself, so anyone can find their own. */
export function LanguageMenu({ signedIn = false, className }: { signedIn?: boolean; className?: string }) {
  const { lang } = useRms()
  // In the header a phone only has room for the icon
  const compact = signedIn
  const current = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${t("Language")}: ${current.name}`}
        className={cn(
          "khmer-safe inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-3 text-xs font-medium whitespace-nowrap text-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.04)] transition-colors outline-none hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring/40",
          className
        )}
      >
        <Languages className="size-3.5 text-primary" />
        <span lang={current.code} className={compact ? "hidden sm:inline" : undefined}>{current.name}</span>
        <ChevronDown className={cn("size-3.5 text-muted-foreground", compact && "hidden sm:block")} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {LANGUAGES.map((l) => (
          <DropdownMenuItem key={l.code} lang={l.code} onClick={() => void setLanguage(l.code, signedIn)} className={cn("khmer-safe", l.code === lang && "font-semibold text-primary")}>
            {l.name}
            {l.code === lang && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
