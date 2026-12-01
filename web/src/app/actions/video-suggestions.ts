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
