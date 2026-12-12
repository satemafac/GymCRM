'use server'

import { revalidatePath } from 'next/cache'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { lbToKg } from '@/lib/units'
import { clientMaxSchema } from '@/lib/validators'
import type { ActionState } from '@/app/actions/scheduling'

/**
 * Set a client's max for one lift (his sheet's "Current maxes", 20261206000001). Saving a lift
 * that is already listed replaces its max: one per lift, as on the sheet. Staff only — the policy
 * says so too, and the database checks the lift is this workspace's and the client is on its roster.
 */
export async function saveClientMax(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can set a max.' }

  const parsed = clientMaxSchema.safeParse({
    clientId: formData.get('clientId'),
    exerciseId: formData.get('exerciseId'),
    maxLb: formData.get('maxLb'),
    testedOn: formData.get('testedOn') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { clientId, exerciseId, maxLb, testedOn } = parsed.data

  const supabase = await createClient()
  const { error } = await supabase.from('client_maxes').upsert(
    {
      tenant_id: ctx.active.tenant_id,
      client_id: clientId,
      exercise_id: exerciseId,
      max_kg: lbToKg(maxLb),
      tested_on: testedOn ?? null,
      updated_by: ctx.profileId,
    },
    { onConflict: 'tenant_id,client_id,exercise_id' },
  )
  if (error) {
    if (/not this workspace|not on this roster/i.test(error.message)) return { error: error.message }
    return { error: 'Could not save that max. Try again.' }
  }

  revalidatePath(`/dashboard/clients/${clientId}`)
  return { ok: 'Saved. Their programs work their loads out from it now.' }
}

/** Take a max off: their loads go back to what their own logged sets say. */
export async function removeClientMax(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can change a max.' }
  const id = formData.get('id')
  if (typeof id !== 'string' || !id) return { error: 'Missing max.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('client_maxes')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('client_id')
  if (error) return { error: 'Could not remove that max. Try again.' }
  if (!data?.length) return { error: 'That max is already gone.' }

  revalidatePath(`/dashboard/clients/${data[0].client_id as string}`)
  return { ok: 'Removed.' }
}
