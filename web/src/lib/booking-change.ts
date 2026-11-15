// The bodies of "log a past session" and "move a session" (O24 b and c) — out of the 'use server'
// file so verify:trainer-booking can drive them as the real trainer, with the client reading their
// own bell. The rules live in SQL (record_past_session, move_booking; 20261115000001); this calls
// them as the caller, then tells the client what changed.
import type { createClient } from '@/lib/supabase/server'
import { notifyBookingMoved, notifySessionRecorded } from '@/lib/notifications'

type Db = Awaited<ReturnType<typeof createClient>>

export async function recordPastSessionAndNotify(
  db: Db,
  a: {
    tenantId: string
    clientId: string
    locationId: string | null
    trainerId: string | null
    startsAt: string
    endsAt: string
    note: string | null
  },
): Promise<{ id: string } | { error: string }> {
  const { data, error } = await db.rpc('record_past_session', {
    _tenant: a.tenantId,
    _client: a.clientId,
    _location: a.locationId,
    _trainer: a.trainerId,
    _starts_at: a.startsAt,
    _ends_at: a.endsAt,
    _note: a.note,
  })
  if (error) return { error: error.message }
  const row = (Array.isArray(data) ? data[0] : data) as { id: string } | null
  if (!row) return { error: 'booking not found' }
  await notifySessionRecorded({ tenantId: a.tenantId, clientId: a.clientId, startsAt: a.startsAt })
  return { id: row.id }
}

/**
 * Move a confirmed session. The client is told only when the new time is still ahead: a session
 * moved into the past (held at 11 instead of 10) is the record being corrected, not news.
 */
export async function moveBookingAndNotify(
  db: Db,
  a: { bookingId: string; startsAt: string; endsAt: string },
  nowMs: number = Date.now(),
): Promise<{ toldClient: boolean } | { error: string }> {
  const { data: before } = await db
    .from('bookings')
    .select('tenant_id, client_id, starts_at')
    .eq('id', a.bookingId)
    .maybeSingle()
  if (!before) return { error: 'booking not found' }

  const { error } = await db.rpc('move_booking', { _booking: a.bookingId, _starts_at: a.startsAt, _ends_at: a.endsAt })
  if (error) return { error: error.message }

  const tell = Date.parse(a.startsAt) > nowMs && Date.parse(a.startsAt) !== Date.parse(before.starts_at as string)
  if (tell) {
    await notifyBookingMoved({
      tenantId: before.tenant_id as string,
      clientId: before.client_id as string,
      fromIso: before.starts_at as string,
      toIso: a.startsAt,
    })
  }
  return { toldClient: tell }
}
