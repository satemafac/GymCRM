'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'

export type ActionState = { error?: string; ok?: string } | undefined

// Mark notifications read. The RPC scopes the update to what the caller may see, so
// there is nothing to authorize here beyond having a session.
export async function markNotificationsRead(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }

  const raw = formData.get('ids')
  const ids =
    typeof raw === 'string' && raw
      ? raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : null

  const supabase = await createClient()
  const { error } = await supabase.rpc('mark_notifications_read', { _ids: ids })
  if (error) return { error: error.message }

  revalidatePath('/dashboard')
  return { ok: 'Marked read.' }
}
