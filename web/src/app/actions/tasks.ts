'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { taskSchema, updateTaskSchema } from '@/lib/validators'

export type ActionState = { error?: string; ok?: string } | undefined

// The trainer's to-do list (O12). Staff only: RLS refuses everyone else, and these checks only
// exist to say so in words rather than as a bare policy error.

async function requireCoach() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return null
  return ctx
}

function refresh() {
  revalidatePath('/dashboard/tasks')
  revalidatePath('/dashboard')
}

function fields(formData: FormData) {
  return {
    title: formData.get('title'),
    dueOn: formData.get('dueOn') || undefined,
    clientId: formData.get('clientId') || undefined,
  }
}

// The roster guard (20261011000003) speaks in database terms; say it in his.
function friendly(message: string): string {
  if (/not on your roster/i.test(message)) return 'That client is not on your roster.'
  return message
}

export async function createTask(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers keep tasks.' }

  const parsed = taskSchema.safeParse(fields(formData))
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { title, dueOn, clientId } = parsed.data

  const supabase = await createClient()
  const { error } = await supabase.from('tasks').insert({
    tenant_id: ctx.active.tenant_id,
    title,
    due_on: dueOn ?? null,
    client_id: clientId ?? null,
    created_by: ctx.profileId,
  })
  if (error) return { error: friendly(error.message) }

  refresh()
  return { ok: 'Added.' }
}

export async function updateTask(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers keep tasks.' }

  const parsed = updateTaskSchema.safeParse({ id: formData.get('id'), ...fields(formData) })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { id, title, dueOn, clientId } = parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tasks')
    .update({
      title,
      // Blank means "clear it": deleting the date makes it a no-date task.
      due_on: dueOn ?? null,
      client_id: clientId ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: friendly(error.message) }
  if (!data || data.length === 0) return { error: 'That task no longer exists.' }

  refresh()
  return { ok: 'Saved.' }
}

/** Tick a task off, or untick it. */
export async function setTaskDone(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers keep tasks.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing task.' }
  const done = formData.get('done') === 'true'

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tasks')
    .update({ done_at: done ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That task no longer exists.' }

  refresh()
  return { ok: done ? 'Done.' : 'Reopened.' }
}

export async function deleteTask(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers keep tasks.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing task.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That task no longer exists.' }

  refresh()
  return { ok: 'Deleted.' }
}
