"use client"

import * as React from "react"
import { applyLanguage, savedLang } from "@/lib/i18n"
import { useRms } from "@/lib/rms/store"

/**
 * Redraws the interface when the language changes, so every t("…") text switches at once, and applies the language
 * saved in this browser on start-up (sign-in then switches to the user's profile choice).
 */
export function LangRoot({ children }: { children: React.ReactNode }) {
  const { lang } = useRms()
  React.useEffect(() => {
    const saved = savedLang()
    if (saved) applyLanguage(saved)
  }, [])
  return <React.Fragment key={lang}>{children}</React.Fragment>
}
