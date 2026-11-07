import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { BusinessForm } from '@/components/business/business-form'
import { getReport } from '@/lib/report-data'
import { RevenueReport } from '@/components/business/revenue-report'
import { getPrograms, getRecentSales } from '@/lib/program-data'
import { ProgramManager } from '@/components/programs/program-manager'
import { SalesList } from '@/components/programs/sales-list'
import { PoliciesForm } from '@/components/business/policies-form'
import { getActiveClientCount, getWaiverAcceptanceCount } from '@/lib/waiver-data'
import { WAIVER_TEMPLATE, agreementTitle, agreementQuotes } from '@/lib/waiver-template'
import { readBranding } from '@/lib/branding'
import { BrandingForm } from '@/components/business/branding-form'
import { readPolicies } from '@/lib/policies'
import { readReminderTimes } from '@/lib/reminder-times'
import { RemindersForm } from '@/components/business/reminders-form'

// Where a trainer edits the business identity their clients see. The mirror of the client's
// profile page, on the trainer's side.
export default async function BusinessPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')
  if (!ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  // One clock reading, taken here, so "is this booking in the past" and the month buckets are
  // judged against the same instant rather than drifting mid-render.
  const nowIso = new Date().toISOString()
  const [{ data: tenant }, report, programs, sales, { data: templates }] = await Promise.all([
    supabase
      .from('tenants')
      .select('name, bio, slug, waiver_text, waiver_version, policies, branding, updated_at')
      .eq('id', ctx.active.tenant_id)
      .maybeSingle(),
    getReport(supabase, ctx.active.tenant_id, nowIso),
    getPrograms(supabase, ctx.active.tenant_id),
    getRecentSales(supabase, ctx.active.tenant_id),
    supabase
      .from('workout_templates')
      .select('id, name')
      .eq('tenant_id', ctx.active.tenant_id)
      // The library only (CLAUDE.md: a program's and a client's copies are workouts too).
      .eq('scope', 'library')
      .order('name'),
  ])

  const waiverVersion = (tenant?.waiver_version as number | null) ?? 0
  const policies = readPolicies(tenant?.policies)
  const reminders = readReminderTimes(tenant?.policies)
  const branding = readBranding(tenant?.branding)
  // The bucket is public, so this is a plain URL rather than a signed one — and it needs no
  // round trip to mint. A cache-buster keeps a replaced logo from showing the old one: the
  // object key never changes (`<tenant>/logo`), so the browser would otherwise serve the
  // previous image until it expired.
  const logoSrc = branding.logoUrl
    ? `${supabase.storage.from('branding').getPublicUrl(branding.logoUrl).data.publicUrl}?v=${
        (tenant?.updated_at as string) ?? ''
      }`
    : null
  // Sequential and deliberately after the parallel block: both counts are only meaningful
  // once we know which waiver version is in force.
  const [acceptedCount, clientCount] = await Promise.all([
    getWaiverAcceptanceCount(supabase, ctx.active.tenant_id, waiverVersion),
    getActiveClientCount(supabase, ctx.active.tenant_id),
  ])

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Business profile</h1>
      <p className="mt-1 text-sm text-muted">Your name and bio, the way clients see them.</p>

      <div className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <BusinessForm
          name={tenant?.name ?? ''}
          bio={(tenant?.bio as string | null) ?? null}
          waiverText={(tenant?.waiver_text as string | null) ?? null}
          // Offered WITH its placeholders, so a saved draft keeps following Policies. Filling
          // them in here is what froze "24 hours" into every agreement before 2026-10-04.
          waiverDraft={WAIVER_TEMPLATE}
          policies={policies}
          agreementTitle={agreementTitle((tenant?.name as string) ?? '')}
          waiverVersion={waiverVersion}
          acceptedCount={acceptedCount}
          clientCount={clientCount}
        />
      </div>

      <div className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-medium text-fg">Branding</h2>
        <BrandingForm
          logoSrc={logoSrc}
          accentColor={branding.accentColor}
          businessName={(tenant?.name as string) ?? ''}
        />
      </div>

      <div className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <PoliciesForm
          cancellationWindowHours={policies.cancellationWindowHours}
          creditValidityDays={policies.creditValidityDays}
          agreement={
            ((tenant?.waiver_text as string | null) ?? '').trim()
              ? agreementQuotes(tenant?.waiver_text as string)
              : null
          }
        />
      </div>

      <div className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <RemindersForm checkInHour={reminders.checkInHour} workoutHour={reminders.workoutHour} />
      </div>

      {/* Programs are built and sold from Workouts → Programs now (O8: "under the workouts
          area"). Products sold before that stay manageable here; with none, this just points
          the way. */}
      <div className="mt-6">
        {programs.length > 0 ? (
          <ProgramManager
            programs={programs}
            tenantSlug={(tenant?.slug as string) ?? ''}
            templates={(templates ?? []).map((t) => ({ id: t.id as string, name: t.name as string }))}
          />
        ) : (
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <h2 className="text-lg font-medium text-fg">Programs for sale</h2>
            <p className="mt-1 text-sm text-muted">
              Build a program in{' '}
              <Link href="/dashboard/programs" className="text-accent transition-opacity hover:opacity-80">
                Workouts → Programs
              </Link>
              , then sell it from a link on its page. Buyers pay, their account is made for them, and
              they start the day they buy.
            </p>
          </section>
        )}
      </div>

      <div className="mt-6">
        <SalesList sales={sales} />
      </div>

      <div className="mt-6">
        <RevenueReport report={report} />
      </div>
    </>
  )
}
