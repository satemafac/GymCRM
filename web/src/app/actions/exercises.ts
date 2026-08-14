'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { isSafeExternalUrl } from '@/lib/utils'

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
