'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { clientTypeSchema } from '@/lib/validators'

export type ActionState = { error?: string; ok?: string } | undefined

// The trainer decides how a client trains — and therefore whether they see programming.
//
// This used to be a question the client answered about themselves during onboarding. It moved
// here the moment it started gating something sold separately. The write goes through the
// caller's own client, so profiles_update_by_coach is the boundary; a profiles trigger
// independently refuses the column to anyone who isn't staff, so moving the form is not the
// only thing standing between a client and free programming.
export async function setClientType(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can set client type.' }

  const parsed = clientTypeSchema.safeParse({
    clientId: formData.get('clientId'),
    clientType: formData.get('clientType'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('profiles')
    .update({ client_type: parsed.data.clientType })
    .eq('id', parsed.data.clientId)
    .select('id')
  if (error) return { error: error.message }
  // RLS returning no rows is the "not your client" case; without this it looks like a success.
  if (!data || data.length === 0) return { error: 'That client is not on your roster.' }

  revalidatePath('/dashboard/clients')
  revalidatePath(`/dashboard/clients/${parsed.data.clientId}`)
  revalidatePath('/dashboard')
  return { ok: 'Saved.' }
}
