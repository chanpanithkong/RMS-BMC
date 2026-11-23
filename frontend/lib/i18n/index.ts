/**
 * Interface translation (English and Khmer). Every visible text goes through t("English text"); with Khmer selected it
 * returns the Khmer entry from km.ts, otherwise (or when an entry is missing) the English text. Placeholders like
 * {name} are filled from the second argument in both languages: t("{count} records", { count: 3 }).
 *
 * The chosen language is saved in this browser and, when signed in, on the user's profile (PUT /auth/me/language),
 * and is sent to the API as Accept-Language so server messages arrive in the same language.
 * Terms follow docs/KHMER_GLOSSARY.md.
 */
import { KM } from "./km"
import { getLang, rms } from "@/lib/rms/store"

export type Lang = "en" | "km"
type Vars = Record<string, unknown>

const STORAGE_KEY = "rms.lang"
const missing = new Set<string>()

function fill(text: string, vars?: Vars) {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])))
}

export function t(en: string, vars?: Vars): string {
  if (getLang() !== "km") return fill(en, vars)
  const km = KM[en]
  if (km === undefined) {
    if (process.env.NODE_ENV !== "production" && !missing.has(en)) {
      missing.add(en)
      ;(globalThis as { __rmsMissingKm?: string[] }).__rmsMissingKm = [...missing]
    }
    return fill(en, vars)
  }
  return fill(km, vars)
}

/** Translate only when a value is one of the known words (status names, order types…); other values pass through. */
export const tv = (value: string | null | undefined) => (value ? (getLang() === "km" && KM[value] !== undefined ? KM[value] : value) : "")

export function savedLang(): Lang | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === "km" || v === "en" ? v : null
  } catch {
    return null
  }
}

function apply(lang: Lang) {
  rms.setLang(lang)
  try {
    localStorage.setItem(STORAGE_KEY, lang)
  } catch {
    // private mode: still applies for this visit
  }
  if (typeof document !== "undefined") document.documentElement.lang = lang
}

/** Switch language; when signed in it is also saved on the user's profile. */
export async function setLanguage(lang: Lang, signedIn: boolean) {
  apply(lang)
  if (signedIn) {
    const { api } = await import("@/lib/api/client")
    await api("PUT", "/auth/me/language", { body: { preferred_language: lang } }).catch(() => undefined)
  }
}

/** Apply a language without saving it to the profile (used at start-up and when sign-in restores the profile's choice). */
export const applyLanguage = apply

export { KM }
