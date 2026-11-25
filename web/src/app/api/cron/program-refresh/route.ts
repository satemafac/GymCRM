import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifyProgramEnding } from '@/lib/notifications'

// Daily: tell the trainer a week before a client's current block runs out, once per block
// (O26, 20261124000001) — "every 6–8 weeks I forget to write the next block".
//
// Who is due is decided by claim_programs_ending and nowhere else; this handler sends what it is
// handed. The claim marks each block in the statement that returns it, so a repeated run, or two
// overlapping ones, cannot send twice, and a missed day is picked up the next (the window is a week).
export async function GET(request: NextRequest) {
  // Fails CLOSED, like every cron here: an unset CRON_SECRET must lock the door, not remove it.
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const { data: tenants, error: tenantsError } = await admin.from('tenants').select('id')
  if (tenantsError) {
    return NextResponse.json({ error: tenantsError.message }, { status: 500 })
  }

  let noticed = 0
  const failed: string[] = []

  for (const t of tenants ?? []) {
    const { data: due, error } = await admin.rpc('claim_programs_ending', { _tenant: t.id })
    // One tenant's failure must not stop the rest — report it and keep going.
    if (error) {
      failed.push(t.id as string)
      continue
    }
    for (const row of (due ?? []) as { client_id: string; title: string; ends_on: string; today: string }[]) {
      noticed++
      await notifyProgramEnding({
        tenantId: t.id as string,
        clientId: row.client_id,
        programTitle: row.title,
        endsOn: row.ends_on,
        today: row.today,
      })
    }
  }

  return NextResponse.json(
    { noticed, tenants: (tenants ?? []).length, failed },
    { status: failed.length > 0 ? 207 : 200 },
  )
}
