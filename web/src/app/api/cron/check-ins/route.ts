import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

// Daily materialisation: turn each tenant's active check-in schedules into dated rows and
// flag anything past due as missed.
//
// The page also calls this RPC on load, which covers the common case. The cron exists for
// the one that matters more: a client who never opens the app still has to show up as
// overdue on the trainer's screen.
export async function GET(request: NextRequest) {
  // Fails CLOSED. This handler holds the service-role key and drives a write across every
  // tenant in the deployment, so an unset CRON_SECRET must lock the door rather than
  // remove it — `if (secret && …)` would turn a missing env var into an open endpoint.
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const { data: tenants, error: tenantsError } = await admin.from('tenants').select('id')
  if (tenantsError) {
    return NextResponse.json({ error: tenantsError.message }, { status: 500 })
  }

  let created = 0
  const failed: string[] = []
  for (const t of tenants ?? []) {
    const { data, error } = await admin.rpc('materialize_check_ins', { _tenant: t.id })
    // One tenant's failure must not stop the rest — report it and keep going.
    if (error) failed.push(t.id as string)
    else created += (data as number) ?? 0
  }

  return NextResponse.json(
    { created, tenants: (tenants ?? []).length, failed },
    { status: failed.length > 0 ? 207 : 200 },
  )
}
