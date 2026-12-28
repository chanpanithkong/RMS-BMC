/**
 * Per-browser appearance: accent colour and text size (the theme itself is handled by next-themes).
 * Applied as data attributes on <html>; globals.css maps them to colour tokens and the root font size.
 * A tiny inline script in the root layout applies the saved choice before the first paint (no flash).
 */
export const ACCENTS = [
  { id: "emerald", label: "Emerald", swatch: "oklch(0.46 0.1 168)" },
  { id: "blue", label: "Blue", swatch: "oklch(0.5 0.16 255)" },
  { id: "violet", label: "Violet", swatch: "oklch(0.5 0.18 295)" },
  { id: "amber", label: "Amber", swatch: "oklch(0.55 0.13 60)" },
  { id: "rose", label: "Rose", swatch: "oklch(0.52 0.17 12)" },
  { id: "slate", label: "Slate", swatch: "oklch(0.42 0.04 255)" },
] as const
export const TEXT_SIZES = [
  { id: "sm", label: "Small" },
  { id: "md", label: "Default" },
  { id: "lg", label: "Large" },
  { id: "xl", label: "Extra large" },
] as const
export type Accent = (typeof ACCENTS)[number]["id"]
export type TextSize = (typeof TEXT_SIZES)[number]["id"]
export interface Appearance {
  accent: Accent
  text: TextSize
}

export const DEFAULT_APPEARANCE: Appearance = { accent: "emerald", text: "md" }
const KEY = "rms.appearance"
const listeners = new Set<() => void>()
let current: Appearance | null = null

function read(): Appearance {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null")
    return {
      accent: ACCENTS.some((a) => a.id === v?.accent) ? v.accent : DEFAULT_APPEARANCE.accent,
      text: TEXT_SIZES.some((t) => t.id === v?.text) ? v.text : DEFAULT_APPEARANCE.text,
    }
  } catch {
    return DEFAULT_APPEARANCE
  }
}

function apply(a: Appearance) {
  const el = document.documentElement
  el.dataset.accent = a.accent
  el.dataset.text = a.text
}

export const appearance = {
  get: (): Appearance => (current ??= read()),
  server: (): Appearance => DEFAULT_APPEARANCE,
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  set(patch: Partial<Appearance>) {
    current = { ...appearance.get(), ...patch }
    try {
      localStorage.setItem(KEY, JSON.stringify(current))
    } catch {
      // private mode or blocked storage: still applies for this page view
    }
    apply(current)
    listeners.forEach((fn) => fn())
  },
  reset() {
    try {
      localStorage.removeItem(KEY)
    } catch {}
    current = DEFAULT_APPEARANCE
    apply(current)
    listeners.forEach((fn) => fn())
  },
}

/** Runs before hydration (inline in the root layout). Keep it dependency-free. */
export const APPEARANCE_BOOT = `try{var a=JSON.parse(localStorage.getItem("${KEY}")||"null")||{},d=document.documentElement;d.dataset.accent=a.accent||"emerald";d.dataset.text=a.text||"md"}catch(e){}`
