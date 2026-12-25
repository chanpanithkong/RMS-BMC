"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowLeft, Paperclip, SendHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { EmptyState, Notice, Page, PageHeader } from "@/components/rms/kit"
import { api } from "@/lib/api/client"
import { can, useSession } from "@/lib/api/session"
import { act, showError, when } from "@/lib/api/use-api"
import { cn } from "@/lib/utils"
import { t, tv } from "@/lib/i18n"

interface Conversation {
  id: string
  name: string | null
  last_text: string | null
  last_message_at: string
  unread_count: number
  can_reply: boolean
  reply_until: string | null
}
interface Thread extends Conversation {
  messages: { id: string; direction: "In" | "Out"; text: string | null; attachments: string[]; created_at: string; sent_by: string | null; status: string | null }[]
}
const REFRESH_MS = 8_000

/** Messages people send to the restaurant's Facebook Page, shared by all branches. */
export default function InboxPage() {
  const { me } = useSession()
  const allowed = can(me, "inbox.use")
  const router = useRouter()
  const selected = useSearchParams().get("c")
  const [list, setList] = React.useState<Conversation[] | null>(null)
  const loadList = React.useCallback(() => api<Conversation[]>("GET", "/inbox/conversations").then(setList), [])
  React.useEffect(() => {
    if (!allowed) return
    loadList().catch(showError)
    const timer = setInterval(() => void loadList().catch(() => undefined), REFRESH_MS)
    return () => clearInterval(timer)
  }, [allowed, loadList])
  const open = (id: string | null) => router.replace(id ? `/inbox?c=${id}` : "/inbox", { scroll: false })

  return (
    <Page>
      <PageHeader title={t("Facebook inbox")} description={t("Messages sent to the restaurant's Facebook Page. Every branch sees the same inbox.")} />
      {me && !allowed ? (
        <Notice tone="info">{t("Your role can't read customer messages.")}</Notice>
      ) : (
        <div className="grid min-h-[60vh] overflow-hidden rounded-xl border bg-card md:grid-cols-[300px_1fr]">
          <ul className={cn("divide-y overflow-y-auto md:max-h-[70vh] md:border-r", selected && "hidden md:block")}>
            {list?.length === 0 && (
              <li className="p-6">
                <EmptyState title={t("No messages yet")} description={t("New messages to the Page appear here once Facebook is connected under Settings → Alerts.")} />
              </li>
            )}
            {!list && <li className="p-4 text-sm text-muted-foreground">{t("Loading…")}</li>}
            {list?.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => open(c.id)}
                  aria-current={c.id === selected ? "true" : undefined}
                  className={cn("w-full p-3 text-left text-sm hover:bg-muted/50", c.id === selected && "bg-accent/50")}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate", c.unread_count > 0 ? "font-semibold" : "font-medium")}>{c.name ?? t("Facebook customer")}</span>
                    <span className="tabular shrink-0 text-xs text-muted-foreground">{when(c.last_message_at)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-muted-foreground">{c.last_text}</span>
                    {c.unread_count > 0 && <span className="tabular shrink-0 rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">{c.unread_count}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {selected ? (
            <ThreadView key={selected} id={selected} onBack={() => open(null)} onChange={() => void loadList().catch(() => undefined)} />
          ) : (
            <p className="hidden place-self-center text-sm text-muted-foreground md:block">{t("Choose a conversation")}</p>
          )}
        </div>
      )}
    </Page>
  )
}

function ThreadView({ id, onBack, onChange }: { id: string; onBack: () => void; onChange: () => void }) {
  const [data, setData] = React.useState<Thread | null>(null)
  const [text, setText] = React.useState("")
  const [sending, setSending] = React.useState(false)
  const endRef = React.useRef<HTMLDivElement>(null)
  const changed = React.useRef(onChange)
  React.useEffect(() => {
    changed.current = onChange
  })
  React.useEffect(() => {
    let live = true
    const load = (first: boolean) =>
      api<Thread>("GET", `/inbox/conversations/${id}`).then(
        async (d) => {
          if (!live) return
          setData(d)
          if (d.unread_count > 0 && document.visibilityState === "visible") {
            await api("POST", `/inbox/conversations/${id}/read`).catch(() => undefined)
            changed.current()
          }
        },
        (e) => first && live && showError(e)
      )
    void load(true)
    const timer = setInterval(() => void load(false), REFRESH_MS)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [id])
  const last = data?.messages.at(-1)?.id
  React.useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" })
  }, [last])

  const send = async () => {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    const ok = await act(async () => setData(await api<Thread>("POST", `/inbox/conversations/${id}/reply`, { body: { text: body } })))
    setSending(false)
    if (ok) {
      setText("")
      onChange()
    }
  }
  return (
    <section className="flex min-h-0 flex-col md:max-h-[70vh]">
      <header className="flex items-center gap-2 border-b p-3">
        <Button size="icon-sm" variant="ghost" className="md:hidden" aria-label={t("Back")} onClick={onBack}>
          <ArrowLeft />
        </Button>
        <h2 className="font-semibold">{data ? (data.name ?? t("Facebook customer")) : t("Loading…")}</h2>
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {data?.messages.map((m) => (
          <div key={m.id} className={cn("flex", m.direction === "Out" && "justify-end")}>
            <div className={cn("max-w-[80%] rounded-xl px-3 py-2 text-sm", m.direction === "Out" ? "bg-primary text-primary-foreground" : "bg-muted")}>
              {m.text && <p className="break-words whitespace-pre-wrap">{m.text}</p>}
              {m.attachments.length > 0 && (
                <p className="flex items-center gap-1 text-xs">
                  <Paperclip className="size-3" aria-hidden />
                  {t("Attachment: open it on Facebook")}
                </p>
              )}
              <p className="mt-1 text-xs opacity-75">
                {when(m.created_at)}
                {m.direction === "Out" && ` · ${m.sent_by ?? t("Automatic")}`}
                {m.status && ` · ${tv(m.status)}`}
              </p>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {data && (
        <footer className="border-t p-3">
          {data.can_reply ? (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void send()
              }}
            >
              <Textarea
                aria-label={t("Reply")}
                placeholder={t("Write a reply…")}
                value={text}
                maxLength={2000}
                rows={2}
                onChange={(e) => setText(e.target.value)}
              />
              <Button type="submit" disabled={sending || !text.trim()}>
                <SendHorizontal />
                {sending ? t("Sending…") : t("Send")}
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">{t("Facebook only allows a reply within 24 hours of the customer's last message. You can answer again when they write.")}</p>
          )}
        </footer>
      )}
    </section>
  )
}
