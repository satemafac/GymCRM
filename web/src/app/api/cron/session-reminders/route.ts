import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifySessionReminder } from '@/lib/notifications'
import { STUDIO_TIME_ZONE } from '@/lib/utils'

// Hourly: remind each client of a confirmed session while it can still be cancelled for free
// (20261026000001) — about three hours before the studio's window closes, never at night.
//
// Which bookings are due, and when, is decided by claim_due_session_reminders and nowhere else —
// this handler sends what it is handed. The claim marks the rows in the same statement that
// returns them, so an overlapping or repeated run cannot double-send; a run that was missed is
// made up by the next one, until the free-cancellation window closes.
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
  let emailed = 0
  const failed: string[] = []

  for (const t of tenants ?? []) {
    const { data: due, error } = await admin.rpc('claim_due_session_reminders', {
      _tenant: t.id,
      _time_zone: STUDIO_TIME_ZONE,
    })
    // One tenant's failure must not stop the rest — report it and keep going.
    if (error) {
      failed.push(t.id as string)
      continue
    }

    for (const row of (due ?? []) as {
      booking_id: string
      client_id: string
      starts_at: string
      location_name: string | null
      free_until: string | null
    }[]) {
      reminded++
      const res = await notifySessionReminder({
        tenantId: t.id as string,
        clientId: row.client_id,
        bookingId: row.booking_id,
        startsAt: row.starts_at,
        locationName: row.location_name,
        freeUntil: row.free_until,
      })
      if (res.emailed) emailed++
    }
  }

  return NextResponse.json(
    { reminded, emailed, tenants: (tenants ?? []).length, failed },
    { status: failed.length > 0 ? 207 : 200 },
  )
}
