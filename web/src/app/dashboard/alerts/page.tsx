import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getNotifications } from '@/lib/scheduling-data'
import { NotificationList } from '@/components/notifications/notification-list'
import { PushToggle } from '@/components/notifications/push-toggle'

export default async function AlertsPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  // A full page can afford more history than the old dropdown, which was capped at 20 to
  // keep the panel short.
  const { items } = await getNotifications(supabase, ctx.active.tenant_id, 50)

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Activity</h1>

      {/* Renders nothing where push isn't supported, so it never leaves an empty shell. */}
      <div className="mt-4">
        <PushToggle />
      </div>

      <section className="mt-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
        {/* The list owns its empty state now, so it can render "nothing here" the instant
            the user clears the feed rather than only on the next server round trip. */}
        <NotificationList items={items} isCoach={ctx.isCoach} />
      </section>
    </>
  )
}
