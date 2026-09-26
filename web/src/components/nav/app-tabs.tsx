'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BellIcon,
  BoltIcon,
  CalendarDaysIcon,
  ChatBubbleLeftRightIcon,
  ClipboardDocumentListIcon,
  Cog6ToothIcon,
  RectangleStackIcon,
  UsersIcon,
} from '@heroicons/react/24/outline'
import { cn } from '@/lib/utils'

export type TabKey =
  | 'today'
  | 'clients'
  | 'schedule'
  | 'library'
  | 'checkins'
  | 'workouts'
  | 'alerts'
  | 'messages'

const ICONS = {
  today: CalendarDaysIcon,
  workouts: BoltIcon,
  clients: UsersIcon,
  schedule: Cog6ToothIcon,
  library: RectangleStackIcon,
  checkins: ClipboardDocumentListIcon,
  alerts: BellIcon,
  messages: ChatBubbleLeftRightIcon,
} as const

export type Tab = {
  key: TabKey
  href: string
  label: string
  /** Unread count. Rendered as a badge and folded into the accessible name. */
  badge?: number
  /**
   * Match this href exactly, never as a prefix. Set on index routes: `/dashboard` is a
   * destination, not a section, and prefix-matching it made it claim every child route
   * that wasn't itself a tab (`/dashboard/library` lit up "Today").
   */
  exact?: boolean
  /**
   * Extra path prefixes this tab owns. A screen reached FROM a tab should keep that tab
   * lit — the exercise library hangs off Workouts, so standing in it you are still "in"
   * Workouts. Answers "where am I?" the way the user actually got there.
   */
  owns?: string[]
}

function matches(tab: Tab, pathname: string): boolean {
  if (pathname === tab.href) return true
  if (!tab.exact && pathname.startsWith(tab.href + '/')) return true
  return (tab.owns ?? []).some((p) => pathname === p || pathname.startsWith(p + '/'))
}

// Longest matching href wins, so /dashboard/clients doesn't also light up /dashboard.
function resolveActive(tabs: Tab[], pathname: string): string | undefined {
  return tabs
    .filter((t) => matches(t, pathname))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href
}

// The active tab, lit optimistically on tap.
//
// These routes are server-rendered per request, so committing a navigation takes a round
// trip. Waiting for it to highlight makes every tab press feel broken for a few hundred
// milliseconds — the press has to be acknowledged on touch, not on arrival. So the tapped
// tab lights immediately and the URL catches up.
//
// The optimistic pick is dropped the moment the path changes at all, so a cancelled,
// redirected or failed navigation can never strand the highlight on the wrong tab.
function useActiveHref(tabs: Tab[]): [string | undefined, (href: string) => void] {
  const pathname = usePathname()
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null)

  if (pending && pathname !== pending.from) setPending(null)

  const optimistic = pending && pending.href !== pathname ? pending.href : undefined
  return [
    optimistic ?? resolveActive(tabs, pathname),
    (href: string) => {
      if (href !== pathname) setPending({ href, from: pathname })
    },
  ]
}

// Phone: the fixed bottom bar.
//
// MUST be rendered outside any element carrying a transform. A transformed ancestor becomes
// the containing block for position:fixed, so the bar stops being viewport-anchored and
// rides along with it — which is exactly what pull-to-refresh did, dragging the bar into
// the middle of the screen and leaving black beneath it.
export function BottomTabBar({ tabs }: { tabs: Tab[] }) {
  const [activeHref, onNavigate] = useActiveHref(tabs)

  return (
    <>
      {/* Phone: fixed bottom bar.
          Deliberately NOT sized from env(safe-area-inset-bottom). Three attempts to tune
          this against the inset all failed on the real device: it resolved far larger than
          iOS's documented 34pt in the installed PWA, and when the app launches without
          viewport-fit applied it resolves to 0 while iOS letterboxes the page — which made
          the bar look like it was floating above a black band. A constant behaves
          identically in both cases. 1.25rem keeps the labels clear of the home-indicator
          glyph without leaving a dead strip under them. */}
      <nav
        aria-label="Main"
        className="app-material fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.06] bg-card/80 pb-5 backdrop-blur-xl backdrop-saturate-150 lg:hidden"
        style={{
          // Horizontal insets still come from env: in landscape the notch genuinely does
          // eat one side, and that value has behaved correctly.
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
      >
        <ul className="flex">
          {tabs.map((t) => {
            const Icon = ICONS[t.key]
            const active = t.href === activeHref
            return (
              <li key={t.key} className="flex-1">
                <Link
                  href={t.href}
                  onClick={() => onNavigate(t.href)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={t.badge ? `${t.label}, ${t.badge} unread` : undefined}
                  className={cn(
                    // 3rem row + the 34px home-indicator inset lands at 82px total, a hair
                    // under iOS's own 83pt tab bar. Still comfortably over the 44px minimum
                    // target. Tightening further has to come out of the inset, which is not
                    // free — see the padding note below.
                    'group flex h-12 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 text-[11px] leading-none',
                    'transition-colors duration-100 ease-out',
                    active ? 'text-brand' : 'text-muted hover:text-fg active:text-fg',
                  )}
                >
                  <span className="relative transition-transform duration-100 ease-out group-active:scale-90">
                    <Icon className="h-5 w-5" aria-hidden />
                    {!!t.badge && (
                      <span
                        className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold tabular-nums text-brand-foreground"
                        aria-hidden
                      >
                        {t.badge > 9 ? '9+' : t.badge}
                      </span>
                    )}
                  </span>
                  {t.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}

// Desktop: sidebar. Part of the normal layout flow, so a transformed ancestor is harmless.
export function SideTabs({ tabs }: { tabs: Tab[] }) {
  const [activeHref, onNavigate] = useActiveHref(tabs)

  return (
    <>
      <nav
        aria-label="Main"
        className="hidden lg:sticky lg:top-6 lg:block lg:h-fit lg:w-52 lg:shrink-0"
      >
        <ul className="space-y-1">
          {tabs.map((t) => {
            const Icon = ICONS[t.key]
            const active = t.href === activeHref
            return (
              <li key={t.key}>
                <Link
                  href={t.href}
                  onClick={() => onNavigate(t.href)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={t.badge ? `${t.label}, ${t.badge} unread` : undefined}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-sm transition-colors',
                    active
                      ? 'bg-brand/15 font-medium text-brand'
                      : 'text-muted hover:bg-elevated hover:text-fg',
                  )}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden />
                  <span className="flex-1">{t.label}</span>
                  {!!t.badge && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-semibold tabular-nums text-brand-foreground">
                      {t.badge > 99 ? '99+' : t.badge}
                    </span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}
