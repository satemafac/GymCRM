'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { programSchema } from '@/lib/validators'

// Authoring sellable programs. Staff-only.
//
// This file may export only async functions (see verify:actions).

export type ActionState = { error?: string; ok?: string } | undefined

async function requireCoach() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return null
  return ctx
}

function refresh() {
  revalidatePath('/dashboard/business')
}

export async function createProgram(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can sell programs.' }

  const parsed = programSchema.safeParse({
    title: String(formData.get('title') ?? ''),
    slug: String(formData.get('slug') ?? ''),
    summary: String(formData.get('summary') ?? '') || undefined,
    description: String(formData.get('description') ?? '') || undefined,
    priceDollars: String(formData.get('priceDollars') ?? ''),
  })
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the details.' }
  const p = parsed.data

  const supabase = await createClient()
  const { error } = await supabase.from('programs').insert({
    tenant_id: ctx.active.tenant_id,
    slug: p.slug,
    title: p.title,
    summary: p.summary ?? null,
    description: p.description ?? null,
    // Dollars in the form, cents in the ledger. Rounded rather than truncated so $49.99
    // doesn't quietly become $49.98.
    price_cents: Math.round(p.priceDollars * 100),
  })
  if (error) {
    if (error.code === '23505') return { error: `You already have a program at /${p.slug}.` }
    return { error: error.message }
  }

  refresh()
  // Created unpublished on purpose — say so, so nobody assumes it is already for sale.
  return { ok: `Created "${p.title}". It's a draft until you publish it.` }
}

/**
 * Publish or unpublish. Takes the intended next state rather than flipping what it finds, so a
 * double-submit lands where the trainer aimed instead of undoing itself — the difference here
 * being whether a product is publicly for sale.
 */
export async function setProgramPublished(
  programId: string,
  published: boolean,
): Promise<{ error?: string }> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can sell programs.' }
  if (!programId) return { error: 'Missing program.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('programs')
    .update({ is_published: published, updated_at: new Date().toISOString() })
    .eq('id', programId)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That program no longer exists.' }

  refresh()
  return {}
}

export async function deleteProgram(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can sell programs.' }

  const id = String(formData.get('programId') ?? '')
  if (!id) return { error: 'Missing program.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('programs')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('title')

  if (error) {
    // on delete restrict from program_purchases: a sold program can't be removed, because the
    // receipt has to keep pointing at something.
    if (error.code === '23503') {
      return { error: 'That program has sold — unpublish it instead of deleting it.' }
    }
    return { error: error.message }
  }
  if (!data || data.length === 0) return { error: 'That program no longer exists.' }

  refresh()
  return { ok: `Deleted "${data[0].title}".` }
}

/**
 * Attach or detach a workout template on a programme.
 *
 * Takes the intended next state rather than flipping what it finds, so a double-tap lands
 * where the trainer aimed. Both ids are re-checked against this tenant: the join table's RLS
 * gates on tenant_id, but a crafted call could otherwise point a foreign template at a local
 * programme and hand a buyer someone else's workout.
 */
export async function setProgramTemplate(
  programId: string,
  templateId: string,
  attached: boolean,
): Promise<{ error?: string }> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage programs.' }
  if (!programId || !templateId) return { error: 'Missing program or workout.' }

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id

  const [{ data: program }, { data: template }] = await Promise.all([
    supabase.from('programs').select('id').eq('id', programId).eq('tenant_id', tenantId).maybeSingle(),
    supabase
      .from('workout_templates')
      .select('id')
      .eq('id', templateId)
      .eq('tenant_id', tenantId)
      // Library workouts only — a program's or a client's own copy is not a product's content.
      .eq('scope', 'library')
      .maybeSingle(),
  ])
  if (!program) return { error: 'That program no longer exists.' }
  if (!template) return { error: 'That workout no longer exists.' }

  if (attached) {
    const { error } = await supabase
      .from('program_templates')
      .upsert(
        { tenant_id: tenantId, program_id: programId, template_id: templateId },
        { onConflict: 'program_id,template_id', ignoreDuplicates: true },
      )
    if (error) return { error: error.message }
  } else {
    const { error } = await supabase
      .from('program_templates')
      .delete()
      .eq('program_id', programId)
      .eq('template_id', templateId)
    if (error) return { error: error.message }
  }

  refresh()
  return {}
}
