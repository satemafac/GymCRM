'use server'

import { revalidatePath } from 'next/cache'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { isTenantClient } from '@/lib/check-in-data'
import { notifyLowCredits } from '@/lib/notifications'

export type ActionState = { error?: string; ok?: string } | undefined

/**
 * "Remind" on the renewal radar: tell a client their sessions are running low.
 *
 * Staff-only, and the client must be on this tenant's roster — RLS would refuse a foreign
 * write anyway, but `isTenantClient` turns a crafted id into a clear refusal instead of a
 * silent no-op. The balance is re-read here rather than trusted from the form, so the
 * message can't be made to say something the ledger doesn't.
 */
export async function nudgeRenewal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can send reminders.' }

  const clientId = String(formData.get('clientId') ?? '')
  if (!clientId) return { error: 'Pick a client.' }

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  if (!(await isTenantClient(supabase, tenantId, clientId))) {
    return { error: 'That client is not on your roster.' }
  }

  const { data: balanceRow } = await supabase
    .from('credit_balances')
    .select('balance')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .maybeSingle()

  // Report what actually happened. "Reminder sent." on a write that failed is worse than an
  // error: the trainer stops chasing a client who was never told anything.
  const { error } = await notifyLowCredits({
    tenantId,
    clientId,
    balance: Number(balanceRow?.balance ?? 0),
  })
  if (error) return { error: 'Could not send the reminder. Try again.' }

  revalidatePath('/dashboard')
  return { ok: 'Reminder sent.' }
}
