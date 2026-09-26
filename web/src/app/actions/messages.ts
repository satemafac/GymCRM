'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { messageSchema } from '@/lib/validators'
import { notifyMessage } from '@/lib/notifications'

export type ActionState = { error?: string; ok?: string } | undefined

/**
 * Send a message in a client's conversation.
 *
 * The same action for both sides. Who may post where is decided by `messages_insert`, not
 * here: the author is always the caller, the thread must belong to an active client of this
 * tenant, and only staff or that client (or their guardian) may write in it. Which SIDE the
 * message came from is set by a trigger, so nothing in this request can claim to be staff.
 */
export async function sendMessage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.profileId) return { error: 'Sign in first.' }

  const parsed = messageSchema.safeParse({
    clientId: formData.get('clientId'),
    body: formData.get('body'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('messages')
    .insert({
      tenant_id: ctx.active.tenant_id,
      client_id: parsed.data.clientId,
      author_id: ctx.profileId,
      body: parsed.data.body,
    })
    .select('id, from_staff')
    .single()
  if (error) {
    // A policy refusal arrives as raw RLS text. The only realistic way to hit it from the UI
    // is a conversation that stopped existing — a client removed from the roster while the
    // thread was open.
    if (/row-level security/i.test(error.message)) {
      return { error: 'This conversation is no longer available.' }
    }
    return { error: error.message }
  }

  // Best-effort, after the message is committed: a failed push must never make a sent
  // message look unsent.
  await notifyMessage({
    tenantId: ctx.active.tenant_id,
    clientId: parsed.data.clientId,
    authorId: ctx.profileId,
    fromStaff: data.from_staff as boolean,
    body: parsed.data.body,
  })

  revalidatePath('/dashboard/messages')
  return { ok: 'sent' }
}

/**
 * Mark the other side's messages in a thread as read.
 *
 * Called when a thread is OPENED, not when a message scrolls into view: this is a small
 * studio's inbox, not a chat app with typing indicators, and "he opened it" is the honest
 * meaning of read here. The RPC decides which side the caller is on.
 */
export async function markThreadRead(clientId: string): Promise<void> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return
  const supabase = await createClient()
  await supabase.rpc('mark_thread_read', { _tenant: ctx.active.tenant_id, _client: clientId })
}
