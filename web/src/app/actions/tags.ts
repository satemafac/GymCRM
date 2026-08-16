'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { tagNameSchema } from '@/lib/validators'

// Client tags. Staff-only at every layer: RLS refuses a client outright, and these gates turn
// that refusal into a sentence a trainer can read instead of a policy error.
//
// NOTE: this file may export only async functions. A stray `export const` here makes the whole
// module throw when the server graph loads it, which on 2026-08-14 meant every logSet answered
// 500 for hours behind a green build. `pnpm verify:actions` now fails on it.

export type ActionState = { error?: string; ok?: string } | undefined

async function requireCoach() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return null
  return ctx
}

function refresh() {
  revalidatePath('/dashboard/clients')
}

export async function createTag(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage tags.' }

  const parsed = tagNameSchema.safeParse(String(formData.get('name') ?? ''))
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Enter a tag name.' }

  const supabase = await createClient()
  const { error } = await supabase
    .from('tags')
    .insert({ tenant_id: ctx.active.tenant_id, name: parsed.data })

  if (error) {
    // The unique index is on lower(name), so this is the "you already have that segment"
    // case — say so, rather than leaking a constraint name.
    if (error.code === '23505') return { error: `You already have a "${parsed.data}" tag.` }
    return { error: error.message }
  }

  refresh()
  return { ok: `Added "${parsed.data}".` }
}

/**
 * Delete a tag and, by cascade, every assignment of it.
 *
 * Destructive and not undoable, so the caller confirms first. The clients themselves are
 * untouched — only the label goes.
 */
export async function deleteTag(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage tags.' }

  const id = String(formData.get('tagId') ?? '')
  if (!id) return { error: 'Missing tag.' }

  const supabase = await createClient()
  // Scoped by tenant as well as id: RLS would refuse a foreign tag anyway, but this turns a
  // silent zero-row delete into a clear message.
  const { data, error } = await supabase
    .from('tags')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('name')

  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That tag no longer exists.' }

  refresh()
  return { ok: `Removed "${data[0].name}".` }
}

/**
 * Add or remove one tag on one client — the roster's per-chip toggle.
 *
 * Takes the intended next state rather than flipping what it finds, so a double-tap or a
 * replayed request lands on the state the trainer chose instead of undoing it.
 */
export async function setClientTag(
  clientId: string,
  tagId: string,
  attached: boolean,
): Promise<{ error?: string }> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage tags.' }
  if (!clientId || !tagId) return { error: 'Missing client or tag.' }

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id

  if (attached) {
    // Idempotent: re-adding an existing pair is a no-op rather than a duplicate-key error.
    const { error } = await supabase
      .from('client_tags')
      .upsert(
        { tenant_id: tenantId, client_id: clientId, tag_id: tagId },
        { onConflict: 'client_id,tag_id' },
      )
    if (error) return { error: error.message }
  } else {
    const { error } = await supabase
      .from('client_tags')
      .delete()
      .eq('tenant_id', tenantId)
      .eq('client_id', clientId)
      .eq('tag_id', tagId)
    if (error) return { error: error.message }
  }

  refresh()
  return {}
}
