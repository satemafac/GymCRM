'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { cancelBookingAndNotify } from '@/lib/booking-cancel'
import {
  bookingRequestSchema,
  createBookingSchema,
  adjustCreditsSchema,
  creditDeadlineSchema,
} from '@/lib/validators'
import { endOfDayIso } from '@/lib/utils'
import { studioTimeToIso } from '@/lib/studio-time'
import {
  notifyBookingRequest,
  notifyBookingDecision,
  notifyBookingCreated,
} from '@/lib/notifications'

export type ActionState = { error?: string; ok?: string } | undefined

// Turn raw Postgres RAISE messages from the credit RPCs into friendly copy.
function friendly(message: string): string {
  if (/insufficient credits/i.test(message)) return "You don't have any session credits left."
  if (/that client already has a session/i.test(message))
    return 'That client already has a session at that time.'
  if (/pick a client/i.test(message)) return 'Pick a client.'
  if (/already have a session/i.test(message)) return 'You already have a session at that time.'
  if (/not a member/i.test(message)) return 'You are not part of this workspace.'
  if (/not allowed/i.test(message)) return 'You are not allowed to do that.'
  if (/cannot (approve|decline|cancel|complete|no-show) a/i.test(message))
    return message.charAt(0).toUpperCase() + message.slice(1) + '.'
  return message
}

// The trainer books a client in directly — no request, no approval, because he IS the
// approver. create_booking() lands it 'confirmed' and takes the credit in the same
// transaction, so the balance moves when the session enters the calendar rather than when
// it is attended. That is the same moment a client's own request moves it.
//
// Note the error copy here addresses the TRAINER, not the client: "that client already has
// a session", "they have no session credits left". Reusing friendly() verbatim would have
// told him he was out of credits.
export async function createBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }
  if (!ctx.isCoach) return { error: 'Only trainers can book a client in.' }

  const parsed = createBookingSchema.safeParse({
    tenantId: ctx.active.tenant_id,
    clientId: formData.get('clientId'),
    locationId: formData.get('locationId') || undefined,
    startsAt: formData.get('startsAt'),
    endsAt: formData.get('endsAt'),
    note: formData.get('note') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  // Typed as studio wall-clock time. new Date() here stored every session four hours early on
  // Vercel, which runs in UTC (lib/studio-time.ts).
  const startsAt = studioTimeToIso(parsed.data.startsAt)
  const endsAt = studioTimeToIso(parsed.data.endsAt)
  if (!startsAt || !endsAt) return { error: 'Pick a time.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('create_booking', {
    _tenant: parsed.data.tenantId,
    _client: parsed.data.clientId,
    _location: parsed.data.locationId ?? null,
    // The booking is his — he is the one standing in the gym for it. The RPC uses this to
    // stop him being in two places at once, which no other path can catch now that there
    // is no approval step to eyeball the clash.
    _trainer: ctx.profileId,
    _starts_at: startsAt,
    _ends_at: endsAt,
    _note: parsed.data.note ?? null,
  })
  if (error) {
    if (/insufficient credits/i.test(error.message)) {
      return { error: 'They have no session credits left — add some first.' }
    }
    return { error: friendly(error.message) }
  }

  await notifyBookingCreated({
    tenantId: parsed.data.tenantId,
    clientId: parsed.data.clientId,
    startsAt,
  })
  revalidatePath('/dashboard')
  revalidatePath(`/dashboard/clients/${parsed.data.clientId}`)
  return { ok: 'Session booked — they have been told.' }
}

// Client requests a session. request_booking() atomically holds one credit and
// creates the booking as 'requested'; insufficient balance rolls the whole thing back.
export async function requestBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }

  const parsed = bookingRequestSchema.safeParse({
    tenantId: ctx.active.tenant_id,
    locationId: formData.get('locationId') || undefined,
    trainerId: formData.get('trainerId') || undefined,
    startsAt: formData.get('startsAt'),
    endsAt: formData.get('endsAt'),
    note: formData.get('note') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  // The free-time form (a workspace with no availability set) types studio time too.
  const startsAt = studioTimeToIso(parsed.data.startsAt)
  const endsAt = studioTimeToIso(parsed.data.endsAt)
  if (!startsAt || !endsAt) return { error: 'Pick a time.' }

  // Same target rule as requestBookings: self, or a dependent you manage. The RPC
  // re-checks with manages_client, so a forged clientId is rejected in the database.
  const rawClient = formData.get('clientId')
  const target = typeof rawClient === 'string' && rawClient ? rawClient : ctx.profileId

  const supabase = await createClient()
  const { error } = await supabase.rpc('request_booking', {
    _tenant: parsed.data.tenantId,
    _location: parsed.data.locationId ?? null,
    _trainer: parsed.data.trainerId ?? null,
    _starts_at: startsAt,
    _ends_at: endsAt,
    _note: parsed.data.note ?? null,
    _client: target,
  })
  if (error) return { error: friendly(error.message) }

  await notifyBookingRequest({
    tenantId: parsed.data.tenantId,
    clientId: target,
    startsAts: [startsAt],
  })
  revalidatePath('/dashboard')
  return { ok: 'Session requested — your trainer will confirm it.' }
}

// Client requests SEVERAL slots at once. Each holds one credit (deduct-on-request),
// so we require balance >= count up front; the trainer later approves some and
// declines others (declined ones restore their credit). Non-atomic across slots,
// but the balance pre-check + distinct picker slots make partial failure rare.
export async function requestBookings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }

  let parsed: unknown
  try {
    parsed = JSON.parse(String(formData.get('slots') ?? '[]'))
  } catch {
    return { error: 'Could not read your selection.' }
  }
  const slots = (Array.isArray(parsed) ? parsed : [])
    .filter(
      (s): s is { startsAt: string; endsAt: string; locationId?: string | null; trainerId?: string | null } =>
        !!s && typeof s.startsAt === 'string' && typeof s.endsAt === 'string',
    )
    .slice(0, 20)
  if (slots.length === 0) return { error: 'Pick at least one time.' }

  // Book for yourself, or for a dependent you manage (request_booking re-checks via
  // manages_client, so a forged clientId is rejected in the database).
  const rawClient = formData.get('clientId')
  const target = typeof rawClient === 'string' && rawClient ? rawClient : ctx.profileId

  const supabase = await createClient()
  const { data: bal } = await supabase
    .from('credit_balances')
    .select('balance')
    .eq('tenant_id', ctx.active.tenant_id)
    .eq('client_id', target)
    .maybeSingle()
  const balance = bal?.balance ?? 0
  if (balance < slots.length) {
    return {
      error: `You have ${balance} credit(s) but selected ${slots.length}. Each request holds one credit until your trainer approves.`,
    }
  }

  let firstError: string | undefined
  const requested: string[] = []
  for (const s of slots) {
    // Picker slots arrive as ISO instants and pass straight through; the same door as a typed
    // time, so no action parses a time any other way.
    const startsAt = studioTimeToIso(s.startsAt)
    const endsAt = studioTimeToIso(s.endsAt)
    if (!startsAt || !endsAt) {
      firstError ??= 'Could not read one of the times.'
      continue
    }
    const { error } = await supabase.rpc('request_booking', {
      _tenant: ctx.active.tenant_id,
      _location: s.locationId ?? null,
      _trainer: s.trainerId ?? null,
      _starts_at: startsAt,
      _ends_at: endsAt,
      _note: null,
      _client: target,
    })
    if (error) firstError ??= friendly(error.message)
    else requested.push(startsAt)
  }
  const ok = requested.length

  if (ok > 0) {
    await notifyBookingRequest({
      tenantId: ctx.active.tenant_id,
      clientId: target,
      startsAts: requested,
    })
  }
  revalidatePath('/dashboard')
  if (ok === 0) return { error: firstError ?? 'Could not request sessions.' }
  return {
    ok:
      ok === slots.length
        ? `Requested ${ok} session${ok > 1 ? 's' : ''} — your trainer will confirm.`
        : `Requested ${ok} of ${slots.length}. ${firstError ?? ''}`.trim(),
  }
}

// Shared runner for the staff's id-based booking transitions (complete, no-show). The RPC
// enforces the real authorization; this only needs a session.
async function transition(rpc: string, formData: FormData, ok: string): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }
  const bookingId = formData.get('bookingId')
  if (typeof bookingId !== 'string' || !bookingId) return { error: 'Missing booking.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc(rpc, { _booking: bookingId })
  if (error) return { error: friendly(error.message) }

  revalidatePath('/dashboard')
  return { ok }
}

export async function approveBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }
  const bookingId = formData.get('bookingId')
  if (typeof bookingId !== 'string' || !bookingId) return { error: 'Missing booking.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('approve_booking', { _booking: bookingId })
  if (error) return { error: friendly(error.message) }

  const b = (Array.isArray(data) ? data[0] : data) as DecisionBooking | null
  if (b) {
    await notifyBookingDecision({
      tenantId: b.tenant_id,
      clientId: b.client_id,
      startsAt: b.starts_at,
      approved: true,
    })
  }
  revalidatePath('/dashboard')
  return { ok: 'Session confirmed.' }
}

// Full booking row shape returned by the decision RPCs.
type DecisionBooking = {
  tenant_id: string
  client_id: string
  starts_at: string
  ends_at: string
  location_id: string | null
}

// Decline a request: always restores the credit + notifies the client. The trainer then
// decides whether to REOPEN the slot (default — declined bookings free the time again) or
// BLOCK it, which carves a one-off availability block over that exact time.
export async function declineBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }
  const bookingId = formData.get('bookingId')
  if (typeof bookingId !== 'string' || !bookingId) return { error: 'Missing booking.' }
  const block = formData.get('block') === 'true'

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('decline_booking', {
    _booking: bookingId,
    _reason: (formData.get('reason') as string) || null,
  })
  if (error) return { error: friendly(error.message) }

  const b = (Array.isArray(data) ? data[0] : data) as DecisionBooking | null
  if (b) {
    await notifyBookingDecision({
      tenantId: b.tenant_id,
      clientId: b.client_id,
      startsAt: b.starts_at,
      approved: false,
    })
  }

  if (block) {
    if (b) {
      const { error: blockErr } = await supabase.from('availability_blocks').insert({
        tenant_id: b.tenant_id,
        location_id: b.location_id ?? null,
        starts_at: b.starts_at,
        ends_at: b.ends_at,
        reason: 'Blocked when declining a request',
      })
      revalidatePath('/dashboard')
      return blockErr
        ? { ok: 'Declined and credit restored, but the time could not be blocked.' }
        : { ok: 'Declined — credit restored and this time is now blocked.' }
    }
  }

  revalidatePath('/dashboard')
  return { ok: 'Declined — credit restored, slot reopened.' }
}

// Cancel one session: a client their own (or a family member's), staff anyone's. Not the shared
// transition(), because a cancel has someone on the other side to tell. The body lives in
// lib/booking-cancel.ts, where verify:trainer-booking runs it as the real roles.
export async function cancelBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }
  const bookingId = formData.get('bookingId')
  if (typeof bookingId !== 'string' || !bookingId) return { error: 'Missing booking.' }

  const supabase = await createClient()
  const res = await cancelBookingAndNotify(
    supabase,
    bookingId,
    (formData.get('reason') as string) || null,
  )
  if ('error' in res) return { error: friendly(res.error) }

  revalidatePath('/dashboard')
  const credit =
    res.creditReturned === false
      ? ' It was a late cancellation, so the credit was not returned.'
      : res.creditReturned
        ? ' The credit is back.'
        : ''
  const told = ctx.isCoach ? 'they have' : 'your trainer has'
  return { ok: `Session cancelled — ${told} been told.${credit}` }
}

export async function markNoShow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return transition('mark_no_show', formData, 'Marked as no-show.')
}

export async function completeBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return transition('complete_booking', formData, 'Session completed.')
}

// Push a client's credit deadline out, or lift it entirely.
//
// This exists because the trainer already does it by hand. A client who paid in October
// resurfaced ten months later; he honoured two sessions as a one-off and told her the policy
// had changed. That judgement call belongs with a human — the nightly sweep enforces the
// default, and this is the override. An empty date means the balance stops expiring.
export async function setCreditDeadline(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can change expiry.' }

  const parsed = creditDeadlineSchema.safeParse({
    clientId: formData.get('clientId'),
    until: formData.get('until') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  // End of the chosen day in the studio zone, not midnight UTC — see endOfDayIso.
  const deadline = parsed.data.until ? endOfDayIso(parsed.data.until) : null

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_credit_deadline', {
    _tenant: ctx.active.tenant_id,
    _client: parsed.data.clientId,
    _deadline: deadline,
  })
  if (error) return { error: friendly(error.message) }

  revalidatePath('/dashboard')
  revalidatePath('/dashboard/clients')
  return { ok: deadline ? `Expires ${parsed.data.until}.` : 'Expiry lifted.' }
}

// Trainer manual credit adjustment (+/-). Staff-only; adjust_credits() re-checks the role.
export async function adjustCredits(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can adjust credits.' }

  const parsed = adjustCreditsSchema.safeParse({
    clientId: formData.get('clientId'),
    amount: formData.get('amount'),
    note: formData.get('note') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { error } = await supabase.rpc('adjust_credits', {
    _tenant: ctx.active.tenant_id,
    _client: parsed.data.clientId,
    _amount: parsed.data.amount,
    _note: parsed.data.note ?? null,
  })
  if (error) return { error: friendly(error.message) }

  revalidatePath('/dashboard')
  const sign = parsed.data.amount > 0 ? '+' : ''
  return { ok: `Adjusted by ${sign}${parsed.data.amount} credit(s).` }
}
