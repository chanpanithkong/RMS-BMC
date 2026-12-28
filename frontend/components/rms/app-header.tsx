"use client"

import { loadCurrent } from "@/lib/api/cash"
import {
  markAllRead,
  markRead,
  useNotificationSync,
} from "@/lib/api/notifications"
import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  Bell,
  Building2,
  CalendarDays,
  ChevronDown,
  CircleUser,
  KeyRound,
  Languages,
  LogOut,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  UserCog,
  Wallet,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AppearanceMenu } from "@/components/rms/appearance-menu"
import { SimpleSelect } from "@/components/rms/kit"
import { LanguageMenu } from "@/components/rms/language-menu"
import { setLanguage, t, tv } from "@/lib/i18n"
import { navForPath, navGroups, roleLabels } from "@/lib/rms/nav"
import { signOut, switchBranch, useSession } from "@/lib/api/session"
import { initials, useRms } from "@/lib/rms/store"
import { cn } from "@/lib/utils"

/** The round controls of the header. */
const CONTROL = "h-10 rounded-full border border-border bg-card shadow-[0_1px_2px_0_rgb(0_0_0/0.04)]"
const PILL = cn(CONTROL, "tabular khmer-safe items-center gap-2 px-3 text-xs font-medium whitespace-nowrap")

const QUICK = [
  { label: "New order (POS)", href: "/pos", nav: "pos" },
  { label: "Seat a table", href: "/tables", nav: "tables" },
  { label: "New reservation", href: "/reservations", nav: "reservations" },
  { label: "Open kitchen screen", href: "/kds", nav: "kitchen" },
  { label: "Purchase orders", href: "/purchasing", nav: "purchasing" },
  { label: "Open or close a cash drawer", href: "/shifts", nav: "shifts" },
]

function QuickActions() {
  const { roles } = useRms()
  const items = navGroups.flatMap((g) => g.items)
  const mine = QUICK.filter((q) => items.find((i) => i.key === q.nav)?.roles.some((r) => roles.includes(r)))
  if (!mine.length) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("Quick action")}
        className="khmer-safe inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold whitespace-nowrap text-primary-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.08)] transition-all outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.98]"
      >
        <Plus className="size-3.5" />
        <span className="hidden xl:inline">{t("Quick action")}</span>
        <ChevronDown className="hidden size-3 xl:inline" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {mine.map((q) => (
          <DropdownMenuItem key={q.href} render={<Link href={q.href} />} className="khmer-safe gap-2.5 text-xs font-medium">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent text-primary">
              <Plus className="size-3.5" />
            </span>
            {t(q.label)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function NotificationBell() {
  const { notices } = useRms()
  const unread = notices.filter((n) => !n.read)
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className={cn(CONTROL, "relative w-10")}
            aria-label={t("Notifications, {0} unread", { 0: unread.length })}
          />
        }
      >
        <Bell />
        {unread.length > 0 && (
          <span className="tabular absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] leading-none font-semibold text-white ring-2 ring-background">
            {unread.length > 99 ? "99+" : unread.length}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b p-3">
          <p className="font-medium">{t("Notifications")}</p>
          <Button variant="ghost" size="xs" onClick={() => void markAllRead()}>
            {t("Mark all read")}</Button>
        </div>
        <ul className="max-h-80 overflow-y-auto">
          {notices.length === 0 && (
            <li className="p-3 text-sm text-muted-foreground">
              {t("No notifications.")}</li>
          )}
          {notices.slice(0, 6).map((n) => (
            <li key={n.id} className="border-b last:border-0">
              <Link
                href={n.href}
                onClick={() => void markRead(n.id)}
                className={cn(
                  "block p-3 text-sm hover:bg-muted",
                  !n.read && "bg-accent/40"
                )}
              >
                <span className="flex justify-between gap-2 font-medium">
                  {n.title}
                  <span className="tabular text-xs font-normal text-muted-foreground">
                    {n.at}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">{n.body}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href="/notifications"
          className="block p-2 text-center text-sm text-primary hover:underline"
        >
          {t("Open notification centre")}</Link>
      </PopoverContent>
    </Popover>
  )
}

export function UserMenu() {
  const { role, userName, lang } = useRms()
  const { me } = useSession()
  const router = useRouter()
  const online = useOnline()
  const branches = me?.branches ?? []
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            className={cn(CONTROL, "gap-2 px-1 text-foreground xl:pr-3")}
            aria-label={t("User menu, {0}", { 0: online ? "online" : "offline" })}
          />
        }
      >
        <span className="relative">
          <Avatar className="size-8">
            <AvatarFallback className="bg-gradient-to-br from-primary to-primary/70 text-[11px] font-semibold text-primary-foreground">
              {initials(userName)}
            </AvatarFallback>
          </Avatar>
          <span
            aria-hidden
            title={online ? t("Online") : t("Offline")}
            className={cn(
              "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-background",
              online ? "bg-success" : "bg-muted-foreground"
            )}
          />
        </span>
        <span className="hidden text-left leading-tight xl:block">
          <span className="block text-sm font-medium">{userName}</span>
          <span className="block text-[11px] text-muted-foreground">
            {tv(roleLabels[role])}
          </span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{userName}</DropdownMenuLabel>
          <DropdownMenuItem render={<Link href="/profile" />}>
            <CircleUser />
            {t("Profile")}</DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/lock" />}>
            <KeyRound />
            {t("Change PIN / lock")}</DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => void setLanguage(lang === "en" ? "km" : "en", !!me)}
          >
            <Languages />
            {lang === "en" ? "ខ្មែរ" : t("English")}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        {branches.length > 1 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <UserCog />
                {t("Switch branch")}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-80 w-52 overflow-y-auto">
                <DropdownMenuGroup>
                  <DropdownMenuRadioGroup
                    value={me?.current_branch.id}
                    onValueChange={(v) => void switchBranch(String(v))}
                  >
                    {branches.map((b) => (
                      <DropdownMenuRadioItem key={b.id} value={b.id}>
                        {b.name_en}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={async () => {
            await signOut()
            router.replace("/login")
          }}
        >
          <LogOut />
          {t("Sign out")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppHeader() {
  const { lang, sessions, userName } = useRms()
  const { me } = useSession()
  const path = usePathname()
  const router = useRouter()
  const [q, setQ] = React.useState("")
  const nav = navForPath(path)
  const session = sessions.find((s) => s.status === "Open" && s.mine)
  useNotificationSync()
  const myId = me?.id
  // Keep the cashier-session indicator current as the user moves between pages.
  React.useEffect(() => {
    if (myId) loadCurrent(myId).catch(() => undefined)
  }, [myId, path])
  const title = nav ? (lang === "km" ? nav.km : nav.en) : "Profile"
  const crumbs = path.split("/").filter(Boolean).slice(1)

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur md:rounded-t-xl lg:px-5">
      <SidebarTrigger className="-ml-1" />
      <Separator
        orientation="vertical"
        className="mr-1 data-vertical:h-4 data-vertical:self-auto"
      />
      <nav
        aria-label={t("Breadcrumb")}
        className="khmer-safe hidden min-w-0 items-center gap-1 truncate text-sm md:flex"
      >
        {nav && crumbs.length > 0 ? (
          <Link
            href={nav.href}
            className="text-muted-foreground hover:text-foreground"
          >
            {title}
          </Link>
        ) : (
          <span className="font-medium">{title}</span>
        )}
        {crumbs.map((c) => (
          <span key={c} className="truncate font-medium">
            <span className="mx-1 text-muted-foreground">/</span>
            {decodeURIComponent(c)}
          </span>
        ))}
      </nav>
      <form
        className="relative mx-auto hidden max-w-md min-w-32 flex-1 lg:block"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (q.trim()) router.push(`/orders?q=${encodeURIComponent(q.trim())}`)
        }}
      >
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          aria-label={t("Search orders, tables and customers")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("Order no, table, phone…")}
          className="h-10 rounded-full pl-8 text-xs md:text-xs"
        />
      </form>
      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2 lg:ml-0">
        <QuickActions />
        {me && me.branches.length > 1 ? (
          <SimpleSelect
            aria-label={t("Branch")}
            className="hidden h-10! w-32 rounded-full text-xs sm:flex"
            value={me.current_branch.id}
            onChange={(v) => void switchBranch(v)}
            options={me.branches.map((b) => ({
              value: b.id,
              label: b.name_en,
            }))}
          />
        ) : (
          <span className={cn(PILL, "hidden 2xl:inline-flex")}>
            <Building2 className="size-3.5 text-primary" />
            {me?.current_branch.name_en}
          </span>
        )}
        <span
          className={cn(PILL, "hidden 2xl:inline-flex")}
          title={t("Business date")}
        >
          <CalendarDays className="size-3.5 text-muted-foreground" />
          {me?.business_date}
        </span>
        <Link
          href="/shifts"
          className={cn(PILL, "hidden transition-colors hover:border-primary/40 md:inline-flex")}
          title={
            session ? t("Cashier session open ({0})", { 0: session.cashier }) : t("No open cashier session")
          }
        >
          <Wallet
            className={cn("size-3.5", session ? "text-success" : "text-danger")}
          />
          {session ? t("Session open · {0}", { 0: session.cashier === userName ? "you" : session.cashier.split(" ")[0] }) : t("No session")}
        </Link>
        <LanguageMenu signedIn={!!me} />
        <FullscreenButton />
        <AppearanceMenu />
        <NotificationBell />
        <UserMenu />
      </div>
    </header>
  )
}

const noop = () => () => {}

function subscribeOnline(fn: () => void) {
  window.addEventListener("online", fn)
  window.addEventListener("offline", fn)
  return () => {
    window.removeEventListener("online", fn)
    window.removeEventListener("offline", fn)
  }
}
/** Browser connection state (the dot on the avatar). */
function useOnline() {
  return React.useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  )
}

function subscribeFullscreen(fn: () => void) {
  document.addEventListener("fullscreenchange", fn)
  return () => document.removeEventListener("fullscreenchange", fn)
}

/** Full screen for counters and kitchen screens; hidden where the browser doesn't allow it (e.g. iPhone). */
function FullscreenButton() {
  const full = React.useSyncExternalStore(
    subscribeFullscreen,
    () => !!document.fullscreenElement,
    () => false
  )
  const supported = React.useSyncExternalStore(
    noop,
    () => !!document.fullscreenEnabled,
    () => false
  )
  if (!supported) return null
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(CONTROL, "hidden w-10 lg:inline-flex")}
      aria-label={full ? t("Exit full screen") : t("Full screen")}
      title={full ? t("Exit full screen") : t("Full screen")}
      onClick={() =>
        void (
          full
            ? document.exitFullscreen()
            : document.documentElement.requestFullscreen()
        ).catch(() => undefined)
      }
    >
      {full ? <Minimize2 /> : <Maximize2 />}
    </Button>
  )
}
