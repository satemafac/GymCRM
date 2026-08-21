import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { BusinessForm } from '@/components/business/business-form'
import { getReport } from '@/lib/report-data'
import { RevenueReport } from '@/components/business/revenue-report'
import { getPrograms, getRecentSales } from '@/lib/program-data'
import { ProgramManager } from '@/components/programs/program-manager'
import { SalesList } from '@/components/programs/sales-list'
import { getOrigin } from '@/lib/origin'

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
  const [{ data: tenant }, report, programs, origin, sales, { data: templates }] = await Promise.all([
    supabase.from('tenants').select('name, bio, slug').eq('id', ctx.active.tenant_id).maybeSingle(),
    getReport(supabase, ctx.active.tenant_id, nowIso),
    getPrograms(supabase, ctx.active.tenant_id),
    getOrigin(),
    getRecentSales(supabase, ctx.active.tenant_id),
    supabase
      .from('workout_templates')
      .select('id, name')
      .eq('tenant_id', ctx.active.tenant_id)
      .order('name'),
  ])

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Business profile</h1>
      <p className="mt-1 text-sm text-muted">Your name and bio, the way clients see them.</p>

      <div className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <BusinessForm name={tenant?.name ?? ''} bio={(tenant?.bio as string | null) ?? null} />
      </div>

      <div className="mt-6">
        <ProgramManager
          programs={programs}
          tenantSlug={(tenant?.slug as string) ?? ''}
          origin={origin}
          templates={(templates ?? []).map((t) => ({ id: t.id as string, name: t.name as string }))}
        />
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
