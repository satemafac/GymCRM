'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { isSafeExternalUrl } from '@/lib/utils'
import { exerciseMusclesSchema, updateExerciseSchema } from '@/lib/validators'

export type ActionState = { error?: string; ok?: string } | undefined

async function requireCoach() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return null
  return ctx
}

function refresh() {
  revalidatePath('/dashboard/library')
}

// Load the trainer's curated 127 into this tenant. Idempotent server-side, so a double
// click adds nothing; the RPC re-checks the staff role.
export async function seedLibrary(): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage the library.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('seed_exercise_library', {
    _tenant: ctx.active.tenant_id,
  })
  if (error) return { error: error.message }

  refresh()
  const added = typeof data === 'number' ? data : 0
  return {
    ok: added > 0 ? `Added ${added} exercises.` : 'Your library is already up to date.',
  }
}

export async function createExercise(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage the library.' }

  const name = String(formData.get('name') ?? '').trim()
  const category = String(formData.get('category') ?? '').trim()
  const videoUrl = String(formData.get('videoUrl') ?? '').trim()
  if (videoUrl && !isSafeExternalUrl(videoUrl)) {
    return { error: 'Give a full http(s) link to the video.' }
  }
  if (!name) return { error: 'Give the exercise a name.' }
  if (!category) return { error: 'Pick a category.' }

  const supabase = await createClient()
  const { error } = await supabase.from('exercises').insert({
    tenant_id: ctx.active.tenant_id,
    name,
    category,
    video_url: videoUrl || null,
  })
  if (error) {
    // The (tenant, name, category) unique constraint is the guard against a trainer
    // quietly creating a second "Goblet squat" in the same category.
    return {
      error: /duplicate|unique/i.test(error.message)
        ? `"${name}" is already in ${category}.`
        : error.message,
    }
  }

  refresh()
  return { ok: `${name} added.` }
}

// Attach or change a demo video. Kept separate from create so the trainer can fill these
// in over time without re-entering the exercise.
export async function setExerciseVideo(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage the library.' }

  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing exercise.' }
  const videoUrl = String(formData.get('videoUrl') ?? '').trim()
  if (videoUrl && !isSafeExternalUrl(videoUrl)) {
    return { error: 'Give a full http(s) link to the video.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('exercises')
    .update({ video_url: videoUrl || null })
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That exercise no longer exists.' }

  refresh()
  return { ok: videoUrl ? 'Video linked.' : 'Video removed.' }
}

// Archive rather than delete: a retired exercise may still be referenced by past workouts,
// and logged_sets.exercise_id is ON DELETE RESTRICT precisely so history cannot be orphaned.
// The trainer edits an exercise's muscle map himself.
//
// Two rounds of mapping review have gone through a spreadsheet — 15 questions out, answers
// back, a migration written by hand. He asked for this directly: "I want to make it so that
// you can actually edit it yourself" / "oh, that'd be nice" (2026-09-07 ¶100-101). This
// replaces the third round.
//
// No migration was needed: `primary_muscles` / `secondary_muscles` have been on `exercises`
// since 20260810000001, with a check constraint holding the vocabulary and `exercises_manage`
// already restricting writes to staff. The gap was only ever a UI and an action.
export async function setExerciseMuscles(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can edit the muscle map.' }

  const parsed = exerciseMusclesSchema.safeParse({
    exerciseId: formData.get('exerciseId'),
    // Checkbox groups arrive as repeated fields, and getAll gives [] when none are ticked —
    // which is a legitimate answer. "No primary muscle" is how a Mobility drill or a
    // conditioning circuit is honestly described.
    primary: formData.getAll('primary').map(String),
    secondary: formData.getAll('secondary').map(String),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { exerciseId, primary, secondary } = parsed.data

  // A muscle in both lists is the one input mistake the diagram cannot render — it would be
  // drawn twice in two different colours, and which one wins is paint order. Primary wins,
  // because that is what the trainer meant by putting it there.
  const secondaryOnly = secondary.filter((m) => !primary.includes(m))

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('exercises')
    .update({ primary_muscles: primary, secondary_muscles: secondaryOnly })
    .eq('id', exerciseId)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That exercise is no longer in your library.' }

  refresh()
  revalidatePath(`/dashboard/exercises/${exerciseId}`)
  return { ok: 'Muscle map saved.' }
}

/**
 * Rename, recategorise or re-link an exercise — from inside the workout builder.
 *
 * Terrence asked to edit exercises "directly while adding them to workouts" rather than
 * leaving for the library. This changes the exercise EVERYWHERE: every workout that uses it
 * and every client's history, which reads the name through the same row. The builder says so
 * next to the Save button, because on the row beside it "edit" means only this workout.
 *
 * The video link is where his own filmed demos will go — he is recording one per exercise and
 * hosting them as unlisted YouTube videos, which the in-app player already embeds.
 */
export async function updateExercise(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage the library.' }

  const parsed = updateExerciseSchema.safeParse({
    exerciseId: formData.get('exerciseId'),
    name: formData.get('name'),
    category: formData.get('category'),
    videoUrl: formData.get('videoUrl') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { exerciseId, name, category, videoUrl } = parsed.data

  // Checked on write AND on render (isSafeExternalUrl, lib/utils): a demo link is trainer-
  // authored and shown to his clients, so a `javascript:` URL here is a stored-XSS sink.
  if (videoUrl && !isSafeExternalUrl(videoUrl)) {
    return { error: 'Give a full http(s) link to the video.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('exercises')
    .update({ name, category, video_url: videoUrl || null })
    .eq('id', exerciseId)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) {
    return {
      error: /duplicate|unique/i.test(error.message)
        ? `There is already a "${name}" in ${category}.`
        : error.message,
    }
  }
  if (!data || data.length === 0) return { error: 'That exercise is no longer in your library.' }

  refresh()
  revalidatePath('/dashboard/workouts')
  revalidatePath(`/dashboard/exercises/${exerciseId}`)
  return { ok: 'Exercise updated everywhere it is used.' }
}

export async function setExerciseActive(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage the library.' }

  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing exercise.' }
  const isActive = String(formData.get('isActive') ?? '') === 'true'

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('exercises')
    .update({ is_active: isActive })
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That exercise no longer exists.' }

  refresh()
  return { ok: isActive ? 'Restored.' : 'Archived.' }
}
