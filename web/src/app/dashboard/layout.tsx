import { redirect } from 'next/navigation'
import { ArrowRightStartOnRectangleIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getNotifications } from '@/lib/scheduling-data'
import { signOut } from '@/app/actions/auth'
import { InstallPrompt } from '@/components/install-prompt'
import { PullToRefresh } from '@/components/pull-to-refresh'
import { BottomTabBar, SideTabs, type Tab } from '@/components/nav/app-tabs'

// Five destinations is the cap — past that the labels stop being readable on a 375px phone.
//
// Activity took the fifth trainer slot, so Workouts (still a placeholder) came out of the
// bar rather than a working screen. When the builder ships it takes Library's slot and
// Library folds underneath it: a library is a resource for programming, not a peer
// destination. Clients keep Workouts and Check-ins because those are their future primary
// surfaces, and seeing them fill in beats having tabs appear from nowhere.
function trainerTabs(unread: number): Tab[] {
  return [
    { key: 'today', href: '/dashboard', label: 'Today' },
    { key: 'clients', href: '/dashboard/clients', label: 'Clients' },
    { key: 'library', href: '/dashboard/library', label: 'Library' },
    { key: 'alerts', href: '/dashboard/alerts', label: 'Activity', badge: unread },
    { key: 'schedule', href: '/dashboard/scheduling', label: 'Schedule' },
  ]
}

function clientTabs(unread: number): Tab[] {
  return [
    { key: 'today', href: '/dashboard', label: 'Sessions' },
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
