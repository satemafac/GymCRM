import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getLocations, getAvailabilityRules, getPackages } from '@/lib/scheduling-data'
import { LocationManager } from '@/components/scheduling/location-manager'
import { AvailabilityManager } from '@/components/scheduling/availability-manager'
import { PackageManager } from '@/components/scheduling/package-manager'

// Trainer-only setup: locations, weekly availability, and sellable packages.
export default async function SchedulingPage() {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/login')
  if (!ctx.active || !ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const t = ctx.active.tenant_id
  const [locations, rules, packages] = await Promise.all([
    getLocations(supabase, t),
    getAvailabilityRules(supabase, t),
    getPackages(supabase, t),
  ])

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-12">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted">{ctx.active.tenants?.name}</p>
          <h1 className="text-2xl font-medium text-fg">Scheduling setup</h1>
        </div>
        <Link
          href="/dashboard"
          className="rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
        >
          Back
        </Link>
      </header>

      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="text-lg font-medium text-fg">Locations</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Where you train. Bookings and availability reference these.
        </p>
        <LocationManager locations={locations} />
      </section>

      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="text-lg font-medium text-fg">Weekly availability</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Recurring windows clients can book into. Block one-off time off separately.
        </p>
        <AvailabilityManager rules={rules} locations={locations} />
      </section>

      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="text-lg font-medium text-fg">Packages</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Session packs and subscriptions clients can buy. Credits are added on purchase.
        </p>
        <PackageManager packages={packages} />
      </section>
    </main>
  )
}
