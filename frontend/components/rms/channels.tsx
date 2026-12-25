"use client"

/**
 * Settings → Alerts: Telegram and email alerts for staff, order updates for customers, and the Facebook webhook.
 * Keys and passwords are set on the server only; the API reports whether a channel is configured, never the key.
 */
import * as React from "react"
import { Copy, Send, Unplug } from "lucide-react"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import { confirmAction } from "@/components/rms/dialog-host"
import { KV, Notice, Panel, StatusBadge } from "@/components/rms/kit"
import { SettingsForm } from "@/components/rms/settings-form"
import { api } from "@/lib/api/client"
import { can, useSession } from "@/lib/api/session"
import { act, showError, useApi } from "@/lib/api/use-api"
import { t } from "@/lib/i18n"

interface ChannelStatus {
  telegram: { configured: boolean; bot_username: string | null; connected: boolean; chat_title: string | null }
  email: { configured: boolean }
  facebook: { configured: boolean; webhook_ready: boolean; webhook_path: string }
}

const Ready = ({ on, yes, no }: { on: boolean; yes: string; no: string }) => <StatusBadge status={on ? yes : no} tone={on ? "success" : "neutral"} />

export function AlertSettings() {
  const { me } = useSession()
  const manage = can(me, "settings.manage")
  const status = useApi(() => api<ChannelStatus>("GET", "/alerts/status"), [], null as ChannelStatus | null)
  const [links, setLinks] = React.useState<{ group_url: string; private_url: string } | null>(null)
  const s = status.data
  const { reload } = status

  // After the link is opened in Telegram, the server sees it within about 10 seconds. The link lasts 15 minutes.
  React.useEffect(() => {
    if (!links) return
    const timer = setInterval(reload, 5_000)
    const stop = setTimeout(() => setLinks(null), 15 * 60_000)
    return () => {
      clearInterval(timer)
      clearTimeout(stop)
    }
  }, [links, reload])

  const connect = () =>
    api<{ group_url: string; private_url: string }>("POST", "/alerts/telegram-link").then(setLinks, showError)
  const webhook = s ? `${window.location.origin}${s.facebook.webhook_path}` : ""
  return (
    <>
      <Panel
        title={t("Channels")}
        description={t("Keys are set in the server's .env file, not here.")}
        className="max-w-3xl"
        actions={
          manage && (
            <Button variant="outline" onClick={() => void act(() => api("POST", "/alerts/test"), t("Test queued. See Notifications → Delivery log for the result."))}>
              <Send />
              {t("Send test")}
            </Button>
          )
        }
      >
        {!s ? (
          <p className="text-sm text-muted-foreground">{t("Loading…")}</p>
        ) : (
          <div className="grid gap-4">
            <KV
              items={[
                [t("Telegram bot"), s.telegram.bot_username ? `@${s.telegram.bot_username}` : <Ready key="t" on={false} yes="" no={s.telegram.configured ? t("Token not accepted") : t("Not set up")} />],
                [t("Staff Telegram chat"), s.telegram.connected ? (s.telegram.chat_title ?? t("Connected")) : <Ready key="c" on={false} yes="" no={t("Not connected")} />],
                [t("Email server"), <Ready key="e" on={s.email.configured} yes={t("Set up")} no={t("Not set up")} />],
                [t("Facebook Page"), <Ready key="f" on={s.facebook.configured} yes={t("Set up")} no={t("Not set up")} />],
              ]}
            />
            {manage && s.telegram.bot_username && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void connect()}>
                  {s.telegram.connected ? t("Connect another chat instead") : t("Connect Telegram")}
                </Button>
                {s.telegram.connected && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      confirmAction({
                        title: t("Disconnect Telegram?"),
                        effect: t("Alerts for this branch stop arriving in that chat."),
                        confirmLabel: t("Disconnect"),
                        onConfirm: () => {
                          setLinks(null)
                          void act(() => api("POST", "/alerts/telegram-disconnect"), t("Telegram disconnected"), reload)
                        },
                      })
                    }
                  >
                    <Unplug />
                    {t("Disconnect")}
                  </Button>
                )}
              </div>
            )}
            {links && (
              <Notice tone="info">
                <p>{t("Open one of these links in Telegram within 15 minutes. For a group, choose the group, then add the bot.")}</p>
                <p className="mt-2 flex flex-wrap gap-2">
                  <a className={buttonVariants({ size: "sm" })} href={links.group_url} target="_blank" rel="noreferrer">
                    {t("Choose a group")}
                  </a>
                  <a className={buttonVariants({ size: "sm", variant: "outline" })} href={links.private_url} target="_blank" rel="noreferrer">
                    {t("Use my own chat")}
                  </a>
                </p>
              </Notice>
            )}
            <div className="text-sm">
              <p className="font-medium">{t("Facebook webhook address")}</p>
              <p className="mt-1 flex items-center gap-2">
                <code className="min-w-0 rounded bg-muted px-2 py-1 text-xs break-all">{webhook}</code>
                <Button size="icon-sm" variant="ghost" aria-label={t("Copy")} onClick={() => void navigator.clipboard?.writeText(webhook).then(() => toast.success(t("Copied")))}>
                  <Copy />
                </Button>
              </p>
              {!webhook.startsWith("https://") && <p className="mt-1 text-xs text-muted-foreground">{t("Facebook only accepts a public https address, so this one won't work yet.")}</p>}
            </div>
          </div>
        )}
      </Panel>
      <SettingsForm
        group="alerts"
        title={t("Staff alerts")}
        description={t("Sent to the connected Telegram chat and these email addresses. The daily summary contains sales figures.")}
        fields={[
          { name: "telegram_enabled", label: t("Send to Telegram"), type: "switch", half: true },
          { name: "email_enabled", label: t("Send by email"), type: "switch", half: true },
          { name: "email_recipients", label: t("Email addresses (comma separated)"), list: true },
          { name: "new_order", label: t("New online or QR order"), type: "switch", half: true },
          { name: "order_ready", label: t("Order ready"), type: "switch", half: true },
          { name: "low_stock", label: t("Low stock"), type: "switch", half: true },
          { name: "daily_summary", label: t("Daily sales summary"), type: "switch", half: true },
          { name: "summary_hour", label: t("Summary hour (0–23)"), type: "number", min: 0, max: 23, asNumber: true, required: true, half: true, hint: t("Hours up to the day-end time count as the night after.") },
          { name: "language", label: t("Alert language"), type: "select", options: ["English", "Khmer"], required: true, half: true },
        ]}
      />
      <SettingsForm
        group="alerts"
        title={t("Customer order updates")}
        description={t("Online customers choose Telegram or Messenger on their order tracking page. Messages are in English and Khmer.")}
        fields={[
          { name: "customer_telegram", label: t("Telegram updates"), type: "switch", half: true },
          { name: "customer_messenger", label: t("Messenger updates"), type: "switch", half: true },
          { name: "customer_email", label: t("Email when the order is ready or on its way"), type: "switch" },
        ]}
      />
    </>
  )
}
