"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { BookOpenText, ChartColumn, ChevronRight, UsersRound, UtensilsCrossed, Warehouse, type LucideIcon } from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { navForPath, navGroups, roleLabels, type NavItem } from "@/lib/rms/nav"
import { useSession } from "@/lib/api/session"
import { useRms } from "@/lib/rms/store"
import { t, tv } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/** The first group is the daily work and is always in view; the others open and close. */
const [DAILY, ...OFFICE] = navGroups
const GROUP_ICONS: Record<string, LucideIcon> = {
  "Menu & customers": BookOpenText,
  "Back of house": Warehouse,
  "People & cash": UsersRound,
  "Insight & admin": ChartColumn,
}
const HEADING = "khmer-safe px-2.5 py-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase"
const ACTIVE = "bg-card font-medium text-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.06)] ring-1 ring-sidebar-border"
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
const itemClass = (active: boolean, mini: boolean) =>
  cn(
    "khmer-safe group/item relative flex min-h-10 w-full items-center gap-3 rounded-lg text-left text-[0.9rem] transition-colors",
    FOCUS,
    mini ? "justify-center" : "px-3",
    active ? ACTIVE : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
  )
const iconClass = (active: boolean) =>
  cn("size-[18px] shrink-0", active ? "text-primary" : "text-muted-foreground group-hover/item:text-sidebar-accent-foreground")

/** Shows the name beside an icon when the menu is narrow. */
function Hint({ label, show, children }: { label: string; show: boolean; children: React.ReactElement }) {
  if (!show) return children
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname()
  const { role, roles, lang, notices, branch, userName } = useRms()
  const { me } = useSession()
  const { state, isMobile, setOpen, setOpenMobile } = useSidebar()
  const mini = state === "collapsed" && !isMobile
  // Trading name from the restaurant profile (Settings → Restaurant)
  const names = (me?.restaurant ?? {}) as { name_en?: string; name_km?: string | null }
  const active = navForPath(pathname)?.key
  const unread = notices.filter((n) => !n.read).length
  const [opened, setOpened] = React.useState<Record<string, boolean>>({})

  const allowed = (items: NavItem[]) => items.filter((i) => i.roles.some((r) => roles.includes(r)))
  const name = (x: { en: string; km: string }) => (lang === "km" ? x.km : x.en)
  const close = () => setOpenMobile(false)
  const daily = allowed(DAILY.items)
  const office = OFFICE.map((g) => ({ ...g, items: allowed(g.items) })).filter((g) => g.items.length > 0)

  return (
    <Sidebar collapsible="icon" variant="inset" {...props}>
      <SidebarHeader className={cn("p-0", mini ? "items-center py-1" : "px-2 py-1.5")}>
        <Link href="/" onClick={close} aria-label={t("Dashboard")} className={cn("flex min-w-0 items-center gap-3 rounded-lg", FOCUS)}>
          <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-primary/75 text-primary-foreground shadow-sm ring-1 ring-primary/20">
            <UtensilsCrossed className="size-[18px]" />
            <span aria-hidden className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-sidebar bg-gold" />
          </span>
          {!mini && (
            <span className="min-w-0">
              <span className="khmer-safe block truncate text-[15px] leading-snug font-semibold tracking-tight text-foreground">
                {(lang === "km" && names.name_km) || names.name_en || t("Restaurant Management System")}
              </span>
              <span className="khmer-safe block truncate text-[11px] leading-snug text-muted-foreground">
                {branch} {t("branch")}
              </span>
            </span>
          )}
        </Link>
      </SidebarHeader>

      <SidebarContent className="gap-0 overflow-x-hidden px-0.5 pt-2 pb-3 [scrollbar-width:thin]">
        <nav aria-label={t("Main menu")}>
          {daily.length > 0 && !mini && <p className={HEADING}>{t("Daily work")}</p>}
          <ul className="space-y-1">
            {daily.map((item) => (
              <li key={item.key}>
                <Hint label={name(item)} show={mini}>
                  <Link
                    href={item.href}
                    onClick={close}
                    aria-current={active === item.key ? "page" : undefined}
                    aria-label={mini ? name(item) : undefined}
                    className={itemClass(active === item.key, mini)}
                  >
                    <item.icon className={iconClass(active === item.key)} />
                    {!mini && <span className="flex-1 truncate">{name(item)}</span>}
                  </Link>
                </Hint>
              </li>
            ))}
          </ul>

          {office.length > 0 &&
            (mini ? <div className="mx-2 my-3 h-px bg-sidebar-border" /> : <p className={cn(HEADING, "mt-4")}>{t("Back office & management")}</p>)}
          <ul className="space-y-1">
            {office.map((g) => {
              const Icon = GROUP_ICONS[g.en] ?? BookOpenText
              const inside = g.items.some((i) => i.key === active)
              const isOpen = !mini && (opened[g.en] ?? inside)
              const news = unread > 0 && g.items.some((i) => i.key === "notifications")
              return (
                <li key={g.en}>
                  <Hint label={name(g)} show={mini}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={mini ? name(g) : undefined}
                      onClick={() => {
                        if (mini) setOpen(true)
                        setOpened((prev) => ({ ...prev, [g.en]: mini || !isOpen }))
                      }}
                      className={itemClass(mini && inside, mini)}
                    >
                      <Icon className={iconClass(inside)} />
                      {!mini && (
                        <>
                          <span className={cn("flex-1 truncate", inside && "font-medium text-foreground")}>{name(g)}</span>
                          {news && !isOpen && <span aria-hidden className="size-2 rounded-full bg-danger" />}
                          <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
                        </>
                      )}
                    </button>
                  </Hint>
                  {isOpen && (
                    <ul className="mt-1 ml-[21px] space-y-0.5 border-l border-sidebar-border pl-3">
                      {g.items.map((item) => (
                        <li key={item.key}>
                          <Link
                            href={item.href}
                            onClick={close}
                            aria-current={active === item.key ? "page" : undefined}
                            className={cn(
                              "khmer-safe flex min-h-8 items-center gap-2 rounded-lg px-2.5 py-1 text-[13px] transition-colors",
                              FOCUS,
                              active === item.key ? ACTIVE : "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                            )}
                          >
                            <span className="flex-1 truncate">{name(item)}</span>
                            {item.key === "notifications" && unread > 0 && (
                              <span className="tabular rounded-full bg-danger px-1.5 text-[10px] leading-4 font-bold text-white">{unread > 99 ? "99+" : unread}</span>
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </nav>
      </SidebarContent>

      {!mini && me && (
        <SidebarFooter className="p-0 pt-1">
          <div className="rounded-xl border border-sidebar-border bg-background/70 px-3 py-2.5 shadow-[0_1px_2px_0_rgb(0_0_0/0.04)]">
            <div className="flex min-w-0 items-center gap-2">
              <span className="khmer-safe min-w-0 truncate text-sm font-semibold text-foreground">{userName}</span>
              <span className="khmer-safe ml-auto shrink-0 rounded-md bg-sidebar-accent px-1.5 text-[10px] font-medium text-sidebar-accent-foreground">
                {tv(roleLabels[role])}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2 border-t border-sidebar-border pt-2 text-xs">
              <span className="khmer-safe min-w-0 flex-1 truncate">{me.current_branch.name_en}</span>
              <span className="tabular shrink-0 text-[10.5px] text-muted-foreground">{me.business_date}</span>
            </div>
          </div>
        </SidebarFooter>
      )}
      <SidebarRail />
    </Sidebar>
  )
}
