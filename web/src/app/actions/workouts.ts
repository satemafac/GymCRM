'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import {
  assignWorkoutSchema,
  templateItemSchema,
  workoutTemplateSchema,
} from '@/lib/validators'
import { isTenantClient } from '@/lib/check-in-data'
import { hasProgrammingAccess, type ClientTypeValue } from '@/lib/client-type'

export type ActionState = { error?: string; ok?: string } | undefined

async function requireCoach() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return null
  return ctx
}

function refresh() {
  revalidatePath('/dashboard/workouts')
  revalidatePath('/dashboard')
}

export async function createTemplate(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build workouts.' }

  const parsed = workoutTemplateSchema.safeParse({
    name: formData.get('name'),
    notes: formData.get('notes') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { name, notes } = parsed.data

  const supabase = await createClient()
  const { error } = await supabase.from('workout_templates').insert({
    tenant_id: ctx.active.tenant_id,
    name,
    notes: notes || null,
    created_by: ctx.profileId,
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: `${name} created.` }
}

export async function deleteTemplate(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build workouts.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing workout.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('workout_templates')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That workout no longer exists.' }

  refresh()
  return { ok: 'Workout deleted.' }
}

// Add an exercise to a template. Position defaults to the end so the trainer builds
// top-down without thinking about ordering.
export async function addTemplateItem(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build workouts.' }

  const parsed = templateItemSchema.safeParse({
    templateId: formData.get('templateId'),
    exerciseId: formData.get('exerciseId'),
    sets: formData.get('sets') ?? 3,
    reps: formData.get('reps') || undefined,
    weight: formData.get('weight') || undefined,
    restSeconds: formData.get('restSeconds') || undefined,
    groupLabel: formData.get('groupLabel') || undefined,
    notes: formData.get('notes') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { templateId, exerciseId, sets, reps, weight, restSeconds, groupLabel, notes } =
    parsed.data

  const supabase = await createClient()
  const { data: last } = await supabase
    .from('workout_template_items')
    .select('position')
    .eq('template_id', templateId)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle()

  const { error } = await supabase.from('workout_template_items').insert({
    tenant_id: ctx.active.tenant_id,
    template_id: templateId,
    exercise_id: exerciseId,
    position: (last?.position ?? -1) + 1,
    group_label: groupLabel || null,
    sets,
    // Free text on purpose: "8-10", "AMRAP" and "bodyweight" are all real prescriptions.
    reps: reps || null,
    weight: weight || null,
    // 0 is a real answer ("no rest, straight into the next set"), so only an absent value
    // becomes null — which is what leaves the client's rest timer switched off.
    rest_seconds: restSeconds ?? null,
    notes: notes || null,
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Exercise added.' }
}

export async function removeTemplateItem(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build workouts.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing exercise.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('workout_template_items')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That exercise is no longer in this workout.' }

  refresh()
  return { ok: 'Removed.' }
}

// Move an item up or down. Swaps positions with its neighbour rather than renumbering the
// whole list, so two trainers reordering at once cannot scramble each other's work.
export async function moveTemplateItem(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build workouts.' }

  const id = String(formData.get('id') ?? '')
  const direction = String(formData.get('direction') ?? '')
  if (!id || (direction !== 'up' && direction !== 'down')) return { error: 'Missing move.' }

  const supabase = await createClient()
  const { data: item } = await supabase
    .from('workout_template_items')
    .select('id, template_id, position')
    .eq('id', id)
    .maybeSingle()
  if (!item) return { error: 'That exercise is no longer in this workout.' }

  // The adjacent item in the chosen direction: the next higher position when moving down,
  // the next lower when moving up.
  const base = supabase
    .from('workout_template_items')
    .select('id, position')
    .eq('template_id', item.template_id)
  const query =
    direction === 'down'
      ? base.gt('position', item.position).order('position', { ascending: true })
      : base.lt('position', item.position).order('position', { ascending: false })

  const { data: neighbour } = await query.limit(1).maybeSingle()
  if (!neighbour) return { ok: direction === 'up' ? 'Already first.' : 'Already last.' }

  await supabase
    .from('workout_template_items')
    .update({ position: neighbour.position })
    .eq('id', item.id)
  await supabase
    .from('workout_template_items')
    .update({ position: item.position })
    .eq('id', neighbour.id)

  refresh()
  return { ok: 'Reordered.' }
}

// Assign a template to a client for a date. The title is copied, not referenced, so the
// client's history still reads correctly if the template is later renamed or deleted.
export async function assignWorkout(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can assign workouts.' }

  const parsed = assignWorkoutSchema.safeParse({
    templateId: formData.get('templateId'),
    clientId: formData.get('clientId'),
    scheduledOn: formData.get('scheduledOn') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { templateId, clientId, scheduledOn } = parsed.data

  const supabase = await createClient()
  // The RLS policy checks that the CALLER is staff of this tenant — not that the TARGET is
  // one of its clients. Without this a trainer could push a workout onto any profile id.
  if (!(await isTenantClient(supabase, ctx.active.tenant_id, clientId))) {
    return { error: 'That client is not on your roster.' }
  }

  // In-person clients get no programming — that is Terrence's rule, not an inference:
  // "if they're in person, I'm not assigning them nothing." The insert policy enforces it
  // (20260909000002); this check exists to say WHY, because the policy's own refusal
  // surfaces as a bare RLS violation the trainer cannot act on.
  const { data: target } = await supabase
    .from('profiles')
    .select('client_type, full_name')
    .eq('id', clientId)
    .maybeSingle()
  if (!hasProgrammingAccess(target?.client_type as ClientTypeValue | null)) {
    const who = target?.full_name ? `${target.full_name} is` : 'That client is'
    return {
      error: `${who} in-person, so they can't see workouts. Change them to Hybrid or Online first.`,
    }
  }

  const { data: tpl } = await supabase
    .from('workout_templates')
    .select('id, name, tenant_id')
    .eq('id', templateId)
    .maybeSingle()
  if (!tpl || tpl.tenant_id !== ctx.active.tenant_id) return { error: 'Workout not found.' }

  const { error } = await supabase.from('workout_assignments').insert({
    tenant_id: ctx.active.tenant_id,
    client_id: clientId,
    template_id: tpl.id,
    title: tpl.name,
    scheduled_on: scheduledOn || null,
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: `Assigned ${tpl.name}.` }
}
