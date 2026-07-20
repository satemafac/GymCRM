import Link from 'next/link'
import { redirect } from 'next/navigation'
import {
  ArrowRightStartOnRectangleIcon,
  BuildingStorefrontIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getNotifications } from '@/lib/scheduling-data'
import { signOut } from '@/app/actions/auth'
import { InstallPrompt } from '@/components/install-prompt'
import { PullToRefresh } from '@/components/pull-to-refresh'
import { BottomTabBar, SideTabs, type Tab } from '@/components/nav/app-tabs'

// Six is the hard ceiling on a 375px phone — at 11px labels that leaves ~54px of text
// room per tab, which "Check-ins" only just fits. Do not add a seventh.
//
// Workouts holds the slot Library used to: the builder is where the trainer actually
// works, and the exercise library is the raw material for it, reached from that screen.
// A library is a resource for programming, not a peer destination. Check-ins earns its own
// slot instead — it is the client's ranked #1 want, and burying the trainer's half of it
// behind a link would be the wrong side of that trade.
function trainerTabs(unread: number): Tab[] {
  return [
    // exact: /dashboard is the index. Without this it prefix-matches every child route,
    // so standing in the exercise library lit up "Today".
    { key: 'today', href: '/dashboard', label: 'Today', exact: true },
    { key: 'clients', href: '/dashboard/clients', label: 'Clients' },
    // The library is reached from Workouts and feeds it, so it keeps Workouts lit rather
    // than leaving no tab active — you are still inside programming.
    { key: 'workouts', href: '/dashboard/workouts', label: 'Workouts', owns: ['/dashboard/library'] },
    { key: 'checkins', href: '/dashboard/check-ins', label: 'Check-ins' },
    { key: 'alerts', href: '/dashboard/alerts', label: 'Activity', badge: unread },
    { key: 'schedule', href: '/dashboard/scheduling', label: 'Schedule' },
  ]
}

function clientTabs(unread: number): Tab[] {
  return [
    { key: 'today', href: '/dashboard', label: 'Sessions', exact: true },
    { key: 'workouts', href: '/dashboard/workouts', label: 'Workouts' },
    { key: 'checkins', href: '/dashboard/check-ins', label: 'Check-ins' },
    { key: 'alerts', href: '/dashboard/alerts', label: 'Activity', badge: unread },
  ]
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/login')

  // Before a workspace exists the page renders the setup form; no shell, since every tab
  // would lead nowhere.
  if (!ctx.active) return <>{children}</>

  // A newly-accepted client has an empty profile — send them through onboarding once before
  // they land in the app. Clients only: staff don't have an intake, and skipping stamps
  // onboarded_at so this fires exactly once. /onboarding lives outside this layout, so the
  // redirect can't loop.
  if (!ctx.isCoach && !ctx.onboardedAt) redirect('/onboarding')

  const supabase = await createClient()
  const { unread } = await getNotifications(supabase, ctx.active.tenant_id, 1)
  const tabs = ctx.isCoach ? trainerTabs(unread) : clientTabs(unread)

  return (
    <>
      {/* OUTSIDE PullToRefresh, and it must stay that way. Pull-to-refresh puts a transform
          on its wrapper, and a transformed ancestor becomes the containing block for
          position:fixed — so nesting the bar inside made it ride down the screen with the
          page on every pull instead of staying pinned to the bottom. */}
      <BottomTabBar tabs={tabs} />

      <PullToRefresh>
        {/* 7rem clears the fixed bar (48px row + 20px padding + border) with room to spare.
            A constant for the same reason the bar uses one: sizing this from
            env(safe-area-inset-bottom) misbehaved on the real device in both directions. */}
        <div className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:flex lg:gap-8 lg:pb-12 lg:pt-10">
          <SideTabs tabs={tabs} />

          <div className="min-w-0 flex-1 space-y-4 sm:space-y-6">
            <header className="flex items-center justify-between gap-3">
              <p className="truncate text-sm text-muted">{ctx.active.tenants?.name}</p>
              <div className="flex shrink-0 items-center gap-2">
                <InstallPrompt />
                {/* Top-right is where account access lives. A client edits their intake; a
                    trainer edits the business identity clients see. */}
                {ctx.isCoach ? (
                  <Link
                    href="/dashboard/business"
                    aria-label="Business profile"
                    title="Business profile"
                    className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg"
                  >
                    <BuildingStorefrontIcon className="h-5 w-5" aria-hidden />
                  </Link>
                ) : (
                  <Link
                    href="/dashboard/profile"
                    aria-label="Your details"
                    title="Your details"
                    className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg"
                  >
                    <UserCircleIcon className="h-5 w-5" aria-hidden />
                  </Link>
                )}
                <form action={signOut}>
                  <button
                    type="submit"
                    aria-label="Sign out"
                    title="Sign out"
                    className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg"
                  >
                    <ArrowRightStartOnRectangleIcon className="h-5 w-5" aria-hidden />
                  </button>
                </form>
              </div>
            </header>

            {children}
          </div>
        </div>
      </PullToRefresh>
    </>
  )
}
