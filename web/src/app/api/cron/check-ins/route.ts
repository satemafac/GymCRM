import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifyCheckInDue } from '@/lib/notifications'
import { dueDayText } from '@/lib/check-in-reminder'

// Hourly: turn each tenant's active check-in schedules into dated rows and flag anything past due
// as missed (both are safe to repeat — `on conflict do nothing`), then remind whoever has one due.
// A reminder goes out on the due day from the hour the studio chose (20261107000004, O20b; 7 PM
// unless changed — 20261106000001, O20a), on the studio's clock; it used to go with the only run
// of the day, at 08:00 UTC — 3 or 4 AM for the clients.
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
  let reminded = 0
  let emailed = 0
  const failed: string[] = []

  for (const t of tenants ?? []) {
    const { data, error } = await admin.rpc('materialize_check_ins', { _tenant: t.id })
    // One tenant's failure must not stop the rest — report it and keep going.
    if (error) {
      failed.push(t.id as string)
      continue
    }
    created += (data as number) ?? 0

    // Then remind whoever has one due. Claiming and marking happen in a single statement
    // inside the RPC, so an overlapping cron run cannot double-send.
    const { data: due, error: claimErr } = await admin.rpc('claim_due_check_in_reminders', {
      _tenant: t.id,
    })
    if (claimErr) {
      failed.push(t.id as string)
      continue
    }

    for (const row of (due ?? []) as {
      check_in_id: string
      client_id: string
      title: string
      due_on: string
    }[]) {
      reminded++
      const res = await notifyCheckInDue({
        tenantId: t.id as string,
        clientId: row.client_id,
        checkInId: row.check_in_id,
        title: row.title,
        dueText: dueDayText(row.due_on, new Date()),
      })
      if (res.emailed) emailed++
    }
  }

  return NextResponse.json(
    { created, reminded, emailed, tenants: (tenants ?? []).length, failed },
    { status: failed.length > 0 ? 207 : 200 },
  )
}
