import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getNotifications } from '@/lib/scheduling-data'
import { NotificationList } from '@/components/notifications/notification-list'
import { PushToggle } from '@/components/notifications/push-toggle'
import { IosInstallGuide } from '@/components/notifications/ios-install-guide'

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

      {/* Exactly one of these ever renders. PushToggle shows where push can work and is
          silent otherwise; the iOS guide fills the gap that silence used to leave, since on
          an iPhone push is unavailable until the app is on the Home Screen — which Apple
          gives us no way to prompt for. */}
      <div className="mt-4">
        <PushToggle audience={ctx.isCoach ? 'trainer' : 'client'} />
        <IosInstallGuide />
      </div>

      <section className="mt-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
        {/* The list owns its empty state now, so it can render "nothing here" the instant
            the user clears the feed rather than only on the next server round trip. */}
        <NotificationList items={items} isCoach={ctx.isCoach} />
      </section>
    </>
  )
}
