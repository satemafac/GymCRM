'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'

export type VideoActionState = { error?: string; ok?: string } | undefined

const schema = z.object({
  suggestionId: z.string().uuid('Missing suggestion'),
  decision: z.enum(['accept', 'another', 'skip', 'restore'], { message: 'Pick what to do with it' }),
})

/**
 * His decision on a suggested demo (O17): use it, show another, skip the exercise for now, or offer
 * a skipped one again. The database decides who may (staff of the exercise's studio) and that a
 * clip only ever fills an exercise with no video (accept_video_suggestion, 20261128000001).
 */
export async function decideVideoSuggestion(_prev: VideoActionState, formData: FormData): Promise<VideoActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can choose demo videos.' }

  const parsed = schema.safeParse({ suggestionId: formData.get('suggestionId'), decision: formData.get('decision') })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { suggestionId, decision } = parsed.data

  const supabase = await createClient()
  let ok: string
  if (decision === 'accept') {
    const { data, error } = await supabase.rpc('accept_video_suggestion', { _suggestion: suggestionId })
    if (error) return { error: error.message === 'that suggestion has already been decided' ? 'That one was already decided.' : 'Could not add that video. Try again.' }
    // Null: a video was added to the exercise meanwhile, and his own always wins.
    if (!data) return { error: 'That exercise already has a video, so it was left as it is.' }
    ok = 'Added. Clients see it on the exercise now.'
  } else {
    const { error } = await supabase.rpc('decide_video_suggestion', { _suggestion: suggestionId, _decision: decision })
    if (error) return { error: error.message === 'that suggestion has already been decided' ? 'That one was already decided.' : 'Could not save that. Try again.' }
    ok = decision === 'another' ? 'Not that one.' : decision === 'skip' ? 'Skipped for now.' : 'Offered again.'
  }

  revalidatePath('/dashboard/library/videos')
  revalidatePath('/dashboard/library')
  return { ok }
}

const many = z.array(z.string().uuid()).min(1, 'Tick at least one clip').max(500, 'Too many at once')

/** The clips he ticked, added in one go (accept_video_suggestions, 20261212000001). */
export async function acceptSelectedVideoSuggestions(_prev: VideoActionState, formData: FormData): Promise<VideoActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can choose demo videos.' }
  const parsed = many.safeParse(formData.getAll('suggestionId'))
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('accept_video_suggestions', { _suggestions: parsed.data })
  if (error) return { error: 'Could not add those videos. Try again.' }
  const added = Number(data ?? 0)
  revalidatePath('/dashboard/library/videos')
  revalidatePath('/dashboard/library')
  const skipped = parsed.data.length - added
  return {
    ok: `Added ${added} ${added === 1 ? 'video' : 'videos'}.${skipped > 0 ? ` ${skipped} already had one or were decided, so they were left as they are.` : ''}`,
  }
}

/**
 * Every exercise's first clip — the one its card shows — for the studio, or one category of it
 * (accept_all_video_suggestions, 20261212000001). The studio is the caller's own.
 */
export async function acceptAllVideoSuggestions(_prev: VideoActionState, formData: FormData): Promise<VideoActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can choose demo videos.' }
  const raw = formData.get('category')
  const category = typeof raw === 'string' && raw.trim() && raw.length <= 60 ? raw.trim() : null

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('accept_all_video_suggestions', { _tenant: ctx.active.tenant_id, _category: category })
  if (error) return { error: 'Could not add the videos. Try again.' }
  const added = Number(data ?? 0)
  revalidatePath('/dashboard/library/videos')
  revalidatePath('/dashboard/library')
  return { ok: `Added ${added} ${added === 1 ? 'video' : 'videos'}. Clients see them on the exercises now.` }
}
