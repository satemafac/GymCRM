'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { bookingRequestSchema, adjustCreditsSchema } from '@/lib/validators'

export type ActionState = { error?: string; ok?: string } | undefined

// Turn raw Postgres RAISE messages from the credit RPCs into friendly copy.
function friendly(message: string): string {
  if (/insufficient credits/i.test(message)) return "You don't have any session credits left."
  if (/already have a session/i.test(message)) return 'You already have a session at that time.'
  if (/not a member/i.test(message)) return 'You are not part of this workspace.'
  if (/not allowed/i.test(message)) return 'You are not allowed to do that.'
  if (/cannot (approve|decline|cancel|complete|no-show) a/i.test(message))
    return message.charAt(0).toUpperCase() + message.slice(1) + '.'
  return message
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

  const supabase = await createClient()
  const { error } = await supabase.rpc('request_booking', {
    _tenant: parsed.data.tenantId,
    _location: parsed.data.locationId ?? null,
    _trainer: parsed.data.trainerId ?? null,
    _starts_at: new Date(parsed.data.startsAt).toISOString(),
    _ends_at: new Date(parsed.data.endsAt).toISOString(),
    _note: parsed.data.note ?? null,
  })
  if (error) return { error: friendly(error.message) }

  revalidatePath('/dashboard')
  return { ok: 'Session requested — your trainer will confirm it.' }
}

// Shared runner for the id-based booking transitions. The RPC enforces the real
// authorization (staff role, or the owning client for cancels); this only needs a session.
async function transition(
  rpc: string,
  formData: FormData,
  ok: string,
  extra: Record<string, unknown> = {},
): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }
  const bookingId = formData.get('bookingId')
  if (typeof bookingId !== 'string' || !bookingId) return { error: 'Missing booking.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc(rpc, { _booking: bookingId, ...extra })
  if (error) return { error: friendly(error.message) }

  revalidatePath('/dashboard')
  return { ok }
}

export async function approveBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return transition('approve_booking', formData, 'Session confirmed.')
}

export async function declineBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return transition('decline_booking', formData, 'Request declined — credit restored.', {
    _reason: (formData.get('reason') as string) || null,
  })
}

export async function cancelBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return transition('cancel_booking', formData, 'Session cancelled.', {
    _reason: (formData.get('reason') as string) || null,
  })
}

export async function markNoShow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return transition('mark_no_show', formData, 'Marked as no-show.')
}

export async function completeBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return transition('complete_booking', formData, 'Session completed.')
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
