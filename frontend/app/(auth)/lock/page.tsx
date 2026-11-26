"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { FormRow, Keypad } from "@/components/rms/kit"
import { pinSignIn, signInMessage } from "@/lib/api/session"
import { t } from "@/lib/i18n"

export default function LockScreenPage() {
  const router = useRouter()
  const [username, setUsername] = React.useState("")
  const [pin, setPin] = React.useState("")
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  const unlock = async () => {
    if (!username.trim()) return setError("Enter your username.")
    if (pin.length < 4) return setError("Enter your 4–6 digit PIN.")
    setBusy(true)
    try {
      await pinSignIn(username.trim(), pin)
      router.replace("/pos")
    } catch (e) {
      setError(signInMessage(e))
      setPin("")
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle>{t("Enter PIN")}</CardTitle>
        <CardDescription>{t("Switch user on this terminal")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <FormRow label={t("Username")} htmlFor="u">
          <Input id="u" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        </FormRow>
        <div className="flex h-10 items-center justify-center gap-2" aria-live="polite" aria-label={t("{0} digits entered", { 0: pin.length })}>
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className={`size-3 rounded-full border ${i < pin.length ? "bg-primary" : ""}`} />
          ))}
        </div>
        {error && (
          <p role="alert" className="text-center text-sm text-danger">
            {error}
          </p>
        )}
        <Keypad
          value={pin}
          onChange={(v) => {
            setPin(v.slice(0, 6))
            setError("")
          }}
          decimals={false}
        />
        <Button className="h-12" disabled={busy} onClick={() => void unlock()}>
          {busy ? t("Checking…") : t("Unlock")}
        </Button>
        <Link href="/login" className="text-center text-sm underline-offset-4 hover:underline">
          {t("Sign in with password")}</Link>
      </CardContent>
    </Card>
  )
}
