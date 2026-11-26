'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import {
  assignWorkoutSchema,
  templateItemSchema,
  updateTemplateItemSchema,
  updateWorkoutTemplateSchema,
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

/**
 * Rename a workout, or change its note for the client (O1).
 *
 * Terrence, 2026-10-04: he named one "At home workouts" and could not turn it into "day 1" of a
 * series — workouts could only be created or deleted.
 *
 * What a rename does to workouts already handed out is decided in the database, not here: a
 * trigger (20261011000001) carries the new name onto assignments nobody has started, which
 * still read their sets live from this template, and leaves started, finished and skipped ones
 * alone — those are history. The reply says how many followed, because "what happened to the
 * ones I already gave out?" is the question a rename raises.
 */
export async function updateTemplate(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build workouts.' }

  const parsed = updateWorkoutTemplateSchema.safeParse({
    id: formData.get('id'),
    name: formData.get('name'),
    notes: formData.get('notes') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { id, name, notes } = parsed.data

  const supabase = await createClient()
  const { data: before } = await supabase
    .from('workout_templates')
    .select('name')
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .maybeSingle()
  if (!before) return { error: 'That workout no longer exists.' }

  const { error } = await supabase
    .from('workout_templates')
    .update({
      name,
      // Blank means "clear it", as it does on a workout row.
      notes: notes || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
  if (error) return { error: error.message }

  refresh()
  if (before.name === name) return { ok: 'Saved.' }

  const { count } = await supabase
    .from('workout_assignments')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', ctx.active.tenant_id)
    .eq('template_id', id)
    .eq('status', 'assigned')
  const n = count ?? 0
  return {
    ok:
      n === 0
        ? `Renamed to ${name}.`
        : `Renamed to ${name}. ${n} upcoming ${n === 1 ? 'workout shows' : 'workouts show'} the new name; finished ones keep the old one.`,
  }
}

/**
 * Copy a workout — its note and every row, prescription and all — under a new name.
 *
 * Build Day 2 from Day 1 instead of from nothing. The copy is made by `copy_workout_template`
 * (20261011000001) in one transaction, so it can never stop halfway and leave an empty workout
 * that looks like a real one; Programs will use the same function for its days.
 */
export async function duplicateTemplate(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build workouts.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing workout.' }

  const supabase = await createClient()
  // The function copies whatever the caller may read. A trainer in two workspaces could reach a
  // workout of the other one, so hold it to the workspace this screen is showing.
  const { data: source } = await supabase
    .from('workout_templates')
    .select('id')
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .maybeSingle()
  if (!source) return { error: 'That workout no longer exists.' }

  const { data: copyId, error } = await supabase.rpc('copy_workout_template', { _template: id })
  if (error) return { error: error.message }

  const { data: copy } = await supabase
    .from('workout_templates')
    .select('name')
    .eq('id', copyId as string)
    .maybeSingle()

  refresh()
  return { ok: `Copied as ${copy?.name ?? 'a new workout'}.` }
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
    tempo: formData.get('tempo') || undefined,
    intensityPct: formData.get('intensityPct') || undefined,
    rpe: formData.get('rpe') || undefined,
    // A checkbox: present when ticked. Absent is primary, on add and on edit alike.
    tier: formData.get('accessory') ? 'accessory' : 'primary',
    groupLabel: formData.get('groupLabel') || undefined,
    notes: formData.get('notes') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { templateId, exerciseId, sets, reps, weight, restSeconds, tempo, intensityPct, rpe, tier, groupLabel, notes } =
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
    // His spec's three (O9 step 1). Canonical by now: normaliseTempo wrote "31x0" as "3-1-X-0".
    tempo: tempo ?? null,
    intensity_pct: intensityPct ?? null,
    rpe: rpe ?? null,
    tier,
    notes: notes || null,
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Exercise added.' }
}

/**
 * Edit a row already in a workout — its sets, reps, weight, rest, intensity, RPE, tempo, group,
 * notes, or the exercise itself.
 *
 * Terrence, 2026-09: "there's no functions for me to just edit block one, I would have to
 * delete block one and then redo block one instead of being able to edit the sets the reps."
 * He was right. The builder could add, remove and reorder a row, and nothing else — changing
 * 3x10 to 4x8 meant deleting the exercise and adding it back, losing its place in the order.
 *
 * Editing keeps the row's id and position, so a client's already-logged sets still point at
 * it and the workout keeps its shape. Swapping the exercise is allowed and is guarded in the
 * database: a trigger (20260926000002) refuses an exercise from another workspace.
 */
export async function updateTemplateItem(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build workouts.' }

  const parsed = updateTemplateItemSchema.safeParse({
    id: formData.get('id'),
    exerciseId: formData.get('exerciseId'),
    sets: formData.get('sets') ?? 3,
    reps: formData.get('reps') || undefined,
    weight: formData.get('weight') || undefined,
    restSeconds: formData.get('restSeconds') || undefined,
    tempo: formData.get('tempo') || undefined,
    intensityPct: formData.get('intensityPct') || undefined,
    rpe: formData.get('rpe') || undefined,
    // A checkbox: present when ticked. Absent is primary, on add and on edit alike.
    tier: formData.get('accessory') ? 'accessory' : 'primary',
    groupLabel: formData.get('groupLabel') || undefined,
    notes: formData.get('notes') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { id, exerciseId, sets, reps, weight, restSeconds, tempo, intensityPct, rpe, tier, groupLabel, notes } =
    parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('workout_template_items')
    .update({
      exercise_id: exerciseId,
      sets,
      // Blank means "clear it", not "leave it": a trainer who deletes the weight from a row
      // wants the weight gone. Same free-text rules as adding a row.
      reps: reps || null,
      weight: weight || null,
      rest_seconds: restSeconds ?? null,
      tempo: tempo ?? null,
      intensity_pct: intensityPct ?? null,
      rpe: rpe ?? null,
      tier,
      group_label: groupLabel || null,
      notes: notes || null,
    })
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) {
    if (/not in this workspace/i.test(error.message)) return { error: 'Pick an exercise from your library.' }
    return { error: error.message }
  }
  if (!data || data.length === 0) return { error: 'That exercise is no longer in this workout.' }

  refresh()
  return { ok: 'Saved.' }
}

/**
 * Create a brand-new exercise AND put it in this workout, in one step.
 *
 * Replaces the builder's old dead end. Searching for something not in the library used to
 * show "No match — clear the search", and the only way forward was to leave the workout, add
 * the exercise in the library, and come back to find the row again. Terrence asked for
 * adding his own to be easier; this is the place it was hardest.
 *
 * One action rather than two: the sets and reps he has already typed come along, and there is
 * no moment where the exercise exists but the row does not.
 */
export async function addNewExerciseToTemplate(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build workouts.' }

  const name = String(formData.get('newName') ?? '').trim()
  const category = String(formData.get('newCategory') ?? '').trim()
  if (!name) return { error: 'Give the new exercise a name.' }
  if (name.length > 120) return { error: 'That name is too long.' }
  if (!category) return { error: 'Pick a category for it.' }

  const supabase = await createClient()
  const { data: created, error: createErr } = await supabase
    .from('exercises')
    .insert({ tenant_id: ctx.active.tenant_id, name, category })
    .select('id')
    .single()
  if (createErr) {
    if (!/duplicate|unique/i.test(createErr.message)) return { error: createErr.message }
    // (tenant, name, category) is unique — the guard against a second "Goblet squat". But the
    // builder's search hides ARCHIVED exercises, so an archived one is exactly the case that
    // reaches here, and "search for it instead" would send him to a search that cannot find
    // it. Say where it actually is; un-archiving it behind his back would undo his own choice.
    const { data: existing } = await supabase
      .from('exercises')
      .select('is_active')
      .eq('tenant_id', ctx.active.tenant_id)
      .eq('name', name)
      .eq('category', category)
      .maybeSingle()
    return {
      error:
        existing && !existing.is_active
          ? `"${name}" is archived — restore it from your Exercise library to use it.`
          : `"${name}" is already in ${category} — search for it instead.`,
    }
  }

  // Reuse the ordinary add path, so a row created this way is identical to any other.
  const fd = new FormData()
  for (const [k, v] of formData.entries()) fd.set(k, v)
  fd.set('exerciseId', created.id as string)
  const added = await addTemplateItem(undefined, fd)
  if (added?.error) return added

  revalidatePath('/dashboard/library')
  return { ok: `${name} added to your library and this workout.` }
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
    // A library workout only. A program's day or another client's copy is not something to hand
    // out on its own — the form never offers one, and a crafted request must not either.
    .eq('scope', 'library')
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
