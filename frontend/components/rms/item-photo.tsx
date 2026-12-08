"use client"

/** Menu item photos (FR-POS-001): shown on the POS and customer menus, chosen on the Menu item page. */
import * as React from "react"
import { Camera, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { mediaUrl } from "@/lib/api/client"
import { t } from "@/lib/i18n"

/** A photo, or the fallback when there is none or it can't be loaded. Decorative: the item's name is always next to it. */
export function ItemPhoto({ src, className, fallback = null }: { src?: string | null; className?: string; fallback?: React.ReactNode }) {
  const [broken, setBroken] = React.useState<string | null>(null)
  if (!src || broken === src) return fallback
  // eslint-disable-next-line @next/next/no-img-element -- the API already serves a small WebP
  return <img src={mediaUrl(src)} alt="" loading="lazy" decoding="async" className={className} onError={() => setBroken(src)} />
}

const MAX = 10 * 1024 * 1024

/** `value`: undefined keeps the saved photo, null removes it, a File replaces it. It is sent when the item is saved. */
export function PhotoField({ current, value, onChange }: { current?: string | null; value: File | null | undefined; onChange: (v: File | null | undefined) => void }) {
  const input = React.useRef<HTMLInputElement>(null)
  // Not revoked: it only points at the chosen file, and the browser frees it when the page closes.
  const preview = React.useMemo(() => (value ? URL.createObjectURL(value) : null), [value])
  const src = value === undefined ? current : preview
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex size-32 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted text-muted-foreground">
        <ItemPhoto src={src} className="size-full object-cover" fallback={<Camera className="size-6" aria-hidden />} />
      </div>
      <div className="grid gap-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => input.current?.click()}>
            <Camera />
            {src ? t("Replace photo") : t("Choose photo")}
          </Button>
          {src && (
            <Button type="button" variant="ghost" onClick={() => onChange(current ? null : undefined)}>
              <Trash2 />
              {t("Remove photo")}
            </Button>
          )}
        </div>
        <p className="max-w-sm text-xs text-muted-foreground">{t("JPG, PNG or WebP up to 10 MB. On a phone you can take the photo. It is saved with the item.")}</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-label={t("Choose photo")}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = "" // so the same file can be chosen again
          if (!file) return
          if (file.size > MAX) return void toast.error(t("The photo is larger than 10 MB."))
          onChange(file)
        }}
      />
    </div>
  )
}

const KEY = "rms.pos.photos"
const listeners = new Set<() => void>()
const read = () => {
  try {
    return localStorage.getItem(KEY) !== "off"
  } catch {
    return true
  }
}
/** Whether this device's POS shows photos (on unless switched off). */
export function usePosPhotos(): [boolean, () => void] {
  const on = React.useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    read,
    () => true
  )
  const toggle = () => {
    try {
      localStorage.setItem(KEY, on ? "off" : "on")
    } catch {}
    listeners.forEach((l) => l())
  }
  return [on, toggle]
}
