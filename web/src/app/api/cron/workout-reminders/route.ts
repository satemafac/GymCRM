import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifyWorkoutReminder } from '@/lib/notifications'

// Hourly: on the morning a workout is due, remind the client at the hour the studio chose
// (O20c, 20261107000004). Off unless the studio has picked an hour.
//
// Who is due, and when, is decided by claim_due_workout_reminders and nowhere else — this handler
// sends what it is handed. The claim marks the rows in the same statement that returns them, so an
// overlapping or repeated run cannot double-send, and it answers only within three hours of the
// chosen time, so a missed morning is skipped rather than sent in the evening.
export async function GET(request: NextRequest) {
  // Fails CLOSED, like every cron here: this holds the service-role key and messages clients
  // across every tenant, so an unset CRON_SECRET must lock the door rather than remove it.
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const { data: tenants, error: tenantsError } = await admin.from('tenants').select('id')
  if (tenantsError) {
    return NextResponse.json({ error: tenantsError.message }, { status: 500 })
  }

  let reminded = 0
  const failed: string[] = []

  for (const t of tenants ?? []) {
    const { data: due, error } = await admin.rpc('claim_due_workout_reminders', { _tenant: t.id })
    // One tenant's failure must not stop the rest — report it and keep going.
    if (error) {
      failed.push(t.id as string)
      continue
    }
    for (const row of (due ?? []) as { assignment_id: string; client_id: string; title: string }[]) {
      reminded++
      await notifyWorkoutReminder({
        tenantId: t.id as string,
        clientId: row.client_id,
        assignmentId: row.assignment_id,
        title: row.title,
      })
    }
  }

  return NextResponse.json(
    { reminded, tenants: (tenants ?? []).length, failed },
    { status: failed.length > 0 ? 207 : 200 },
  )
}
