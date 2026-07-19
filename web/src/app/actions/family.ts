'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'

export type ActionState = { error?: string; ok?: string } | undefined

// A guardian adds a family member (a login-less athlete they manage). add_dependent()
// creates the profile and enrolls them in the tenant atomically, and authorizes the
// caller (guardian for themselves, or staff on a client's behalf).
export async function addDependent(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }

  const fullName = formData.get('fullName')
  if (typeof fullName !== 'string' || !fullName.trim()) return { error: 'Enter a name.' }
  const guardianId = formData.get('guardianId')

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_dependent', {
    _tenant: ctx.active.tenant_id,
    _full_name: fullName.trim(),
    _guardian: typeof guardianId === 'string' && guardianId ? guardianId : null,
  })
  if (error) {
    return {
      error: /not allowed/i.test(error.message)
        ? 'You are not allowed to add a family member here.'
        : error.message,
    }
  }

  revalidatePath('/dashboard')
  return { ok: `${fullName.trim()} added.` }
}
