import 'server-only'
import type { createClient } from '@/lib/supabase/server'
import { notifyBookingCancelled } from '@/lib/notifications'

type DB = Awaited<ReturnType<typeof createClient>>

// The row cancel_booking returns: the booking, now cancelled.
type CancelledBooking = {
  id: string
  tenant_id: string
  client_id: string
  starts_at: string
  cancelled_by: string | null
}

export type CancelResult = { error: string } | { creditReturned: boolean | null }

/**
 * Cancel one session as the signed-in caller, then tell the other side.
 *
 * The body of the cancelBooking action, kept out of the 'use server' module so a suite can run
 * it as the real roles (verify:trainer-booking). `db` is the caller's own client: cancel_booking
 * decides who may cancel and whether the credit comes back.
 *
 * Telling people happens here, not in cancel_booking, so SQL that cancels in bulk — stopping a
 * weekly series goes through cancel_booking — sends one message for the lot, not one per week.
 */
export async function cancelBookingAndNotify(
  db: DB,
  bookingId: string,
  reason: string | null,
): Promise<CancelResult> {
  const { data, error } = await db.rpc('cancel_booking', { _booking: bookingId, _reason: reason })
  if (error) return { error: error.message }
  const b = (Array.isArray(data) ? data[0] : data) as CancelledBooking | null
  if (!b) return { error: 'booking not found' }

  // cancel_booking has already decided whether the credit came back (always for staff; for a
  // client, only outside the cancellation window) and wrote its answer to the ledger. Read that
  // rather than re-derive the rule here against a second clock. The ledger's read policy covers
  // the client, their guardian and staff, so the caller's own client can see it.
  const { data: entry } = await db
    .from('credit_ledger')
    .select('type')
    .eq('booking_id', b.id)
    .in('type', ['cancel_restore', 'late_cancel_forfeit'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  const creditReturned = entry ? entry.type === 'cancel_restore' : null

  await notifyBookingCancelled({
    tenantId: b.tenant_id,
    bookingId: b.id,
    clientId: b.client_id,
    startsAt: b.starts_at,
    cancelledBy: b.cancelled_by,
    creditReturned,
  })
  return { creditReturned }
}
