import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { BusinessForm } from '@/components/business/business-form'

// Where a trainer edits the business identity their clients see. The mirror of the client's
// profile page, on the trainer's side.
export default async function BusinessPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')
  if (!ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const { data: tenant } = await supabase
    .from('tenants')
    .select('name, bio')
    .eq('id', ctx.active.tenant_id)
    .maybeSingle()

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Business profile</h1>
      <p className="mt-1 text-sm text-muted">Your name and bio, the way clients see them.</p>

      <div className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <BusinessForm name={tenant?.name ?? ''} bio={(tenant?.bio as string | null) ?? null} />
      </div>
    </>
  )
}
