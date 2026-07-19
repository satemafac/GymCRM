'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BellIcon,
  BoltIcon,
  CalendarDaysIcon,
  UsersIcon,
  Cog6ToothIcon,
  ClipboardDocumentListIcon,
  RectangleStackIcon,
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

const ICONS = {
  today: CalendarDaysIcon,
  workouts: BoltIcon,
  clients: UsersIcon,
  schedule: Cog6ToothIcon,
  library: RectangleStackIcon,
  checkins: ClipboardDocumentListIcon,
  alerts: BellIcon,
} as const

export type Tab = {
  key: TabKey
  href: string
  label: string
  /** Unread count. Rendered as a badge and folded into the accessible name. */
  badge?: number
}

// Adaptive navigation, per HIG: a bottom tab bar on phones (thumb reach, always visible)
// and a sidebar from lg up, where a bottom bar would waste a 1024px-wide screen. Capped at
// five destinations — past that the labels stop being readable and the tap targets shrink.
export function AppTabs({ tabs }: { tabs: Tab[] }) {
  const pathname = usePathname()

  // Longest matching href wins, so /dashboard/clients doesn't also light up /dashboard.
  const activeHref = tabs
    .filter((t) => pathname === t.href || pathname.startsWith(t.href + '/'))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href

  return (
    <>
      {/* Phone: fixed bottom bar.
          The bar's own background extends under the home indicator (so the blur reaches
          the screen edge) while the padding pushes the tappable row above it. This only
          works because the root layout sets viewport-fit=cover — without that the insets
          report 0 and the tabs sit under the indicator. px insets handle landscape, where
          the notch eats into one side. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur lg:hidden"
        style={{
          // Clamped, not raw. iOS's home-indicator inset is 34pt, but measured on an
          // installed PWA (iPhone 15 Pro, 393x852) env(safe-area-inset-bottom) came back
          // near 98px, which made the bar 147pt tall against iOS's own 83pt. Whatever the
          // browser is reporting there, honouring it verbatim is wrong — so clamp to the
          // real inset. The floor keeps labels off the screen edge on devices with none.
          paddingBottom: 'max(min(env(safe-area-inset-bottom), 2.125rem), 0.375rem)',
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
                  aria-current={active ? 'page' : undefined}
                  aria-label={t.badge ? `${t.label}, ${t.badge} unread` : undefined}
                  className={cn(
                    // 3rem row + the 34px home-indicator inset lands at 82px total, a hair
                    // under iOS's own 83pt tab bar. Still comfortably over the 44px minimum
                    // target. Tightening further has to come out of the inset, which is not
                    // free — see the padding note below.
                    'flex h-12 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 text-[11px] leading-none transition-colors',
                    active ? 'text-brand' : 'text-muted hover:text-fg',
                  )}
                >
                  <span className="relative">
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

      {/* Desktop: sidebar. */}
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
