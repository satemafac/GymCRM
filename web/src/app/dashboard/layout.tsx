import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getNotifications } from '@/lib/scheduling-data'
import { signOut } from '@/app/actions/auth'
import { InstallPrompt } from '@/components/install-prompt'
import { RefreshControls } from '@/components/refresh-controls'
import { NotificationBell } from '@/components/notifications/notification-bell'
import { AppTabs, type Tab } from '@/components/nav/app-tabs'

// Tabs are role-specific: a client has no roster or setup screen, and showing empty
// destinations would be worse than not showing them (HIG: explain or omit, never a dead
// tab). Capped at five per role.
// Five is the cap — past that the labels stop being readable on a 375px phone. Workouts
// and Check-ins are live destinations with honest "coming next" screens rather than hidden
// tabs, so the shape of the app is visible as it fills in.
const TRAINER_TABS: Tab[] = [
  { key: 'today', href: '/dashboard', label: 'Today' },
  { key: 'clients', href: '/dashboard/clients', label: 'Clients' },
  { key: 'workouts', href: '/dashboard/workouts', label: 'Workouts' },
  { key: 'library', href: '/dashboard/library', label: 'Library' },
  { key: 'schedule', href: '/dashboard/scheduling', label: 'Schedule' },
]

const CLIENT_TABS: Tab[] = [
  { key: 'today', href: '/dashboard', label: 'Sessions' },
  { key: 'workouts', href: '/dashboard/workouts', label: 'Workouts' },
  { key: 'checkins', href: '/dashboard/check-ins', label: 'Check-ins' },
]

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/login')

  // Before a workspace exists the page itself renders the setup form; no shell, since
  // every tab would lead nowhere.
  if (!ctx.active) return <>{children}</>

  const supabase = await createClient()
  const notifications = await getNotifications(supabase, ctx.active.tenant_id)
  const tabs = ctx.isCoach ? TRAINER_TABS : CLIENT_TABS

  return (
    // Bottom padding reserves the bar's height plus the home-indicator inset, so the last
    // card clears it on every device rather than relying on a guessed constant. Written as
    // a utility rather than an inline style so lg:pb-12 can still win on desktop, where
    // the bar becomes a sidebar.
    <div className="mx-auto max-w-6xl px-4 pb-[calc(env(safe-area-inset-bottom)_+_4.5rem)] pt-6 sm:px-6 lg:flex lg:gap-8 lg:pb-12 lg:pt-10">
      {tabs.length > 1 && <AppTabs tabs={tabs} />}

      <div className="min-w-0 flex-1 space-y-4 sm:space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{ctx.active.tenants?.name}</p>
          <div className="flex items-center gap-2 sm:gap-3">
            <NotificationBell items={notifications.items} unread={notifications.unread} />
            <RefreshControls />
            <InstallPrompt />
            <form action={signOut}>
              <button
                type="submit"
                className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
              >
                Sign out
              </button>
            </form>
          </div>
        </header>

        {children}
      </div>
    </div>
  )
}
