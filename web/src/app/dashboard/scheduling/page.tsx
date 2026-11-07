import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getOrigin } from '@/lib/origin'
import { signFeedToken } from '@/lib/ical'
import { supportedTimezones } from '@/lib/timezones'
import { getLocations, getAvailabilityRules, getPackages, getClients } from '@/lib/scheduling-data'
import { getPackagesInUse, getWaitingOffers } from '@/lib/package-offers'
import { LocationManager } from '@/components/scheduling/location-manager'
import { AvailabilityCalendar } from '@/components/scheduling/availability-calendar'
import { PackageManager } from '@/components/scheduling/package-manager'
import { CopyField } from '@/components/scheduling/copy-field'

// Trainer-only setup: locations, weekly availability, and sellable packages — one tap in from the
// Schedule calendar (O19), which is what Schedule opens on.
export default async function SchedulingPage() {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/login')
  if (!ctx.active || !ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const t = ctx.active.tenant_id
  const [locations, rules, packages, origin, inUse, offers, clients] = await Promise.all([
    getLocations(supabase, t),
    getAvailabilityRules(supabase, t),
    getPackages(supabase, t),
    getOrigin(),
    getPackagesInUse(supabase, t),
    getWaitingOffers(supabase, t),
    getClients(supabase, t),
  ])
  // Deleting a location cascades to its availability windows, so the Remove control
  // needs the real count to warn with.
  const ruleCounts = rules.reduce<Record<string, number>>((acc, r) => {
    if (r.location_id) acc[r.location_id] = (acc[r.location_id] ?? 0) + 1
    return acc
  }, {})
  // Resolve the IANA zone list on the server only. Node and the browser ship different
  // tzdata, so computing it in the client component made SSR and hydration disagree.
  const timezones = supportedTimezones()
  const feedToken = signFeedToken(ctx.profileId)
  const feedUrl = feedToken ? `${origin}/api/ical/${feedToken}` : null

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-8 sm:space-y-6 sm:px-6 sm:py-12">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted">{ctx.active.tenants?.name}</p>
          <h1 className="text-2xl font-medium text-fg">Scheduling setup</h1>
        </div>
        <Link
          href="/dashboard/schedule"
          className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
        >
          Back to the calendar
        </Link>
      </header>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">Locations</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Where you train. Bookings and availability reference these.
        </p>
        <LocationManager locations={locations} timezones={timezones} ruleCounts={ruleCounts} />
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">Weekly availability</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Recurring windows clients can book into. Tap a day to add or adjust its hours.
        </p>
        <AvailabilityCalendar rules={rules} locations={locations} />
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">Packages</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Session packs and subscriptions clients can buy. Credits are added on purchase. Hide one
          from the shop to sell it to a single client: send it to them.
        </p>
        <PackageManager
          packages={packages}
          inUse={[...inUse]}
          offers={offers}
          clients={clients.map((c) => ({ id: c.client_id, name: c.name ?? c.email ?? 'Client' }))}
        />
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">Calendar feed</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Subscribe to your confirmed sessions in Google Calendar (or any calendar app) with
          this private link. Add it via “From URL” — don’t share it.
        </p>
        {feedUrl ? (
          <CopyField value={feedUrl} />
        ) : (
          <p className="text-sm text-muted">
            Set <code className="text-subtle">ICAL_SECRET</code> (or{' '}
            <code className="text-subtle">CRON_SECRET</code>) to enable the calendar feed.
          </p>
        )}
      </section>
    </main>
  )
}
