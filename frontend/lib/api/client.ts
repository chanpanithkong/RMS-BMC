/**
 * Typed client for the RMS FastAPI backend.
 * Types come from lib/api/schema.d.ts, generated from the backend OpenAPI spec:
 *   npx openapi-typescript@7.4.4 http://localhost:8000/api/v1/openapi.json -o lib/api/schema.d.ts
 *
 * Money values arrive as decimal strings ("12.99"). Display them as-is or with Intl;
 * never do arithmetic on them in the browser (the backend is authoritative, SRS C-02).
 */
import type { components, paths } from "./schema"
import { getLang } from "@/lib/rms/store"

export type Schemas = components["schemas"]
const configuredUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
/** "same-origin" (Docker, behind nginx): the API is at the address the page was opened from. */
export const API_URL =
  configuredUrl === "same-origin" ? (typeof window === "undefined" ? "" : window.location.origin) : configuredUrl.replace(/\/$/, "")

/** Full address of a photo the API stores; links to other sites and local previews stay as they are. */
export const mediaUrl = (path: string) => (path.startsWith("/") ? API_URL + path : path)

export interface ApiErrorBody {
  code: string
  message: string
  details?: { field?: string; issue?: string }[]
  correlation_id: string
  [extra: string]: unknown
}

export class ApiError extends Error {
  constructor(public status: number, public body: ApiErrorBody) {
    super(body.message)
  }
  get code() {
    return this.body.code
  }
}

let accessToken: string | null = null
let branchId: string | null = null
export const setAccessToken = (t: string | null) => (accessToken = t)
export const setBranch = (id: string | null) => (branchId = id)

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
interface Options {
  body?: unknown
  query?: Record<string, string | number | boolean | undefined | null>
  /** Pass true to generate a key, or a string to reuse one when retrying (BR-030). */
  idempotent?: boolean | string
  ifMatch?: number
  signal?: AbortSignal
  /** Extra headers, e.g. X-Customer-Token on the public ordering pages. */
  headers?: Record<string, string | undefined>
}

/** A random UUID v4. crypto.randomUUID exists only on https and localhost, so build it for http addresses on the local network. */
export const newIdempotencyKey = (): string => {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

let refreshing: Promise<boolean> | null = null

let onSessionLost: () => void = () => undefined
/** Called when the server says the session is over, so the app can show the sign-in page. */
export const setSessionLostHandler = (handler: () => void) => (onSessionLost = handler)

/** Exchange the HttpOnly refresh cookie for a new access token. Concurrent callers share one request (the backend rotates refresh tokens). */
async function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      for (let attempt = 0; ; attempt++) {
        const r = await fetch(`${API_URL}/api/v1/auth/refresh`, { method: "POST", credentials: "include" })
        if (r.ok) {
          accessToken = (await r.json()).access_token
          return true
        }
        const code = (await r.json().catch(() => null))?.error?.code
        // Another tab refreshed in the same moment: the browser now has its new cookie, so try again with that.
        if (code === "REFRESH_RACE" && attempt < 3) {
          await new Promise((done) => setTimeout(done, 300 * (attempt + 1)))
          continue
        }
        if (r.status === 401) onSessionLost()
        return false
      }
    } finally {
      setTimeout(() => (refreshing = null), 0)
    }
  })()
  return refreshing
}
export const refreshSession = refresh

export async function api<T = unknown>(method: Method, path: keyof paths | string, opts: Options = {}, retried = false): Promise<T> {
  const url = new URL(`${API_URL}/api/v1${path}`)
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v))
  const headers: Record<string, string> = { Accept: "application/json" }
  // FormData (file uploads) sets its own multipart content type.
  const isForm = typeof FormData !== "undefined" && opts.body instanceof FormData
  if (opts.body !== undefined && !isForm) headers["Content-Type"] = "application/json"
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  if (branchId) headers["X-Branch-Id"] = branchId
  headers["Accept-Language"] = getLang() === "km" ? "km" : "en" // server messages in the interface language
  if (opts.idempotent) headers["Idempotency-Key"] = typeof opts.idempotent === "string" ? opts.idempotent : newIdempotencyKey()
  if (opts.ifMatch !== undefined) headers["If-Match"] = String(opts.ifMatch)
  for (const [k, v] of Object.entries(opts.headers ?? {})) if (v) headers[k] = v

  const res = await fetch(url, {
    method,
    headers,
    body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
    credentials: "include", // the refresh token travels only in an HttpOnly cookie
    signal: opts.signal,
  })
  if (res.status === 401 && !retried && !String(path).startsWith("/auth/")) {
    if (await refresh()) return api<T>(method, path, opts, true)
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: { code: "HTTP_ERROR", message: res.statusText, correlation_id: "" } }))
    throw new ApiError(res.status, body.error)
  }
  if (res.status === 204) return undefined as T
  const type = res.headers.get("content-type") ?? ""
  return (type.includes("json") ? res.json() : res.text()) as Promise<T>
}

export async function login(username: string, password: string) {
  const data = await api<Schemas["TokenOut"]>("POST", "/auth/login", { body: { username, password } })
  accessToken = data.access_token
  return data
}

export async function logout() {
  await api("POST", "/auth/logout").catch(() => undefined)
  accessToken = null
}

/** Subscribe to real-time topics, e.g. `station:<branchId>:HOT`. Reconnects and resubscribes automatically. */
export function connectRealtime(topics: string[], onEvent: (event: { topic: string; type: string; data: Record<string, unknown> }) => void) {
  let ws: WebSocket | null = null
  let closed = false
  let delay = 1000
  const open = () => {
    if (!accessToken) return
    ws = new WebSocket(`${API_URL.replace(/^http/, "ws")}/api/v1/ws?token=${encodeURIComponent(accessToken)}`)
    ws.onopen = () => {
      delay = 1000
      topics.forEach((topic) => ws?.send(JSON.stringify({ action: "subscribe", topic })))
    }
    ws.onmessage = (m) => {
      const event = JSON.parse(m.data)
      if (event.type !== "subscribed") onEvent(event)
    }
    ws.onclose = () => {
      if (!closed) setTimeout(open, (delay = Math.min(delay * 2, 30000)))
    }
  }
  open()
  return () => {
    closed = true
    ws?.close()
  }
}

/** Download a protected file (attachments, exports) with the current session and save it in the browser. */
export async function download(path: string, filename: string, query?: Record<string, string | undefined>) {
  const url = new URL(`${API_URL}/api/v1${path}`)
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) url.searchParams.set(k, v)
  const get = () =>
    fetch(url, {
      headers: { ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), ...(branchId ? { "X-Branch-Id": branchId } : {}) },
      credentials: "include",
    })
  let res = await get()
  if (res.status === 401 && (await refresh())) res = await get()
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: { code: "HTTP_ERROR", message: res.statusText, correlation_id: "" } }))
    throw new ApiError(res.status, body.error)
  }
  const href = URL.createObjectURL(await res.blob())
  const a = document.createElement("a")
  a.href = href
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 10_000)
}
