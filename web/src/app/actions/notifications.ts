'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'

// Both RPCs scope their writes to what the caller may see (recipient, or a dependent they
// manage), so there's nothing to authorise here beyond having a session.
function refresh() {
  // The Activity page shows the list; the tab bar shows the unread badge. Both read from
  // the same table, so both need re-fetching after a change.
  revalidatePath('/dashboard/alerts')
  revalidatePath('/dashboard')
}

// Mark read. `null` marks everything the caller can see; a list marks just those.
export async function markNotificationsRead(ids: string[] | null): Promise<{ error?: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('mark_notifications_read', { _ids: ids })
  if (error) return { error: error.message }

  refresh()
  return {}
}

// Delete. `null` clears the whole feed; a list dismisses just those.
export async function clearNotifications(ids: string[] | null): Promise<{ error?: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('clear_notifications', { _ids: ids })
  if (error) return { error: error.message }

  refresh()
  return {}
}
