import { redirect } from 'next/navigation'
import { BellIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getNotifications } from '@/lib/scheduling-data'
import { NotificationList } from '@/components/notifications/notification-list'

export default async function AlertsPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  // A full page can afford more history than the old dropdown, which was capped at 20 to
  // keep the panel short.
  const { items, unread } = await getNotifications(supabase, ctx.active.tenant_id, 50)

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Activity</h1>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        {items.length === 0 ? (
          <div className="py-10 text-center">
            <span
              className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-muted"
              aria-hidden
            >
              <BellIcon className="h-6 w-6" />
            </span>
            <p className="text-sm text-muted">
              {ctx.isCoach
                ? 'Booking requests, purchases and renewals will show up here.'
                : 'Confirmations and updates from your trainer will show up here.'}
            </p>
          </div>
        ) : (
          <NotificationList items={items} unread={unread} />
        )}
      </section>
    </>
  )
}
