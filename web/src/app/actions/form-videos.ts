'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { notifyFormVideoReviewed, notifyFormVideoSubmitted } from '@/lib/notifications'
import {
  FORM_VIDEO_BUCKET,
  FORM_VIDEO_MAX_BYTES,
  FORM_VIDEO_MIME_TYPES,
} from '@/lib/form-video-data'
import { formVideoReviewSchema, formVideoStartSchema } from '@/lib/validators'

export type ActionState = { error?: string; ok?: string } | undefined

// Mint a one-time upload URL and record the intent.
//
// Why not just take the File like every other uploader here: server actions are capped at
// 3 MB (next.config.ts) under Vercel's 4.5 MB request ceiling, and a few seconds of phone
// video clears that. So the browser uploads straight to storage with a signed token, and
// this action is the part that decides WHERE — the path is built from the caller's own
// session, never from anything the browser sent. The storage policies authorise on the first
// two path segments, so letting the client name its own key would hand it the authorisation
// decision.
//
// The row is written 'pending'. Nothing reads a pending row, so an upload the browser starts
// and abandons is invisible rather than a broken video in the trainer's queue.
export async function startFormVideoUpload(input: {
  assignmentId: string
  templateItemId?: string | null
  exerciseName: string
  contentType: string
  sizeBytes: number
}): Promise<{ error?: string; id?: string; path?: string; token?: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'Sign in first.' }

  const parsed = formVideoStartSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const d = parsed.data

  if (!FORM_VIDEO_MIME_TYPES.includes(d.contentType as (typeof FORM_VIDEO_MIME_TYPES)[number])) {
    return { error: 'That file is not a video we can play.' }
  }
  if (d.sizeBytes > FORM_VIDEO_MAX_BYTES) {
    return { error: 'That video is over 100 MB. Film a single set, around 30 seconds.' }
  }

  const supabase = await createClient()
  // Read the assignment through the CALLER's client: RLS decides whether this workout is
  // theirs, so a crafted assignment id gets nothing back rather than an upload slot.
  const { data: assignment } = await supabase
    .from('workout_assignments')
    .select('id, tenant_id, client_id')
    .eq('id', d.assignmentId)
    .maybeSingle()
  if (!assignment) return { error: 'That workout is not yours.' }

  const path = `${assignment.tenant_id}/${assignment.client_id}/${assignment.id}/${crypto.randomUUID()}`

  const { data: row, error: rowErr } = await supabase
    .from('form_videos')
    .insert({
      tenant_id: assignment.tenant_id,
      client_id: assignment.client_id,
      assignment_id: assignment.id,
      template_item_id: d.templateItemId ?? null,
      exercise_name: d.exerciseName,
      storage_path: path,
      status: 'pending',
    })
    .select('id')
    .single()
  if (rowErr || !row) return { error: rowErr?.message ?? 'Could not start the upload.' }

  const { data: signed, error: signErr } = await supabase.storage
    .from(FORM_VIDEO_BUCKET)
    .createSignedUploadUrl(path)
  if (signErr || !signed) {
    // Don't leave a pending row pointing at an object that will never exist.
    await supabase.from('form_videos').delete().eq('id', row.id)
    return { error: signErr?.message ?? 'Could not start the upload.' }
  }

  return { id: row.id, path: signed.path, token: signed.token }
}

// The browser says the object landed. Flip pending -> submitted, which is the moment it
// becomes visible to anyone, and tell the trainer.
export async function confirmFormVideo(
  id: string,
  clientNote?: string,
): Promise<{ error?: string; ok?: boolean }> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'Sign in first.' }

  const supabase = await createClient()
  // Scoped to a row still pending, so a replay cannot re-notify the trainer.
  const { data, error } = await supabase
    .from('form_videos')
    .update({ status: 'submitted', client_note: clientNote?.trim() || null })
    .eq('id', id)
    .eq('status', 'pending')
    .select('tenant_id, client_id, assignment_id, exercise_name')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That upload is no longer waiting.' }

  const v = data[0]
  await notifyFormVideoSubmitted({
    tenantId: v.tenant_id as string,
    clientId: v.client_id as string,
    assignmentId: v.assignment_id as string,
    exerciseName: v.exercise_name as string,
  })

  revalidatePath(`/dashboard/workouts/${v.assignment_id}`)
  revalidatePath('/dashboard/workouts')
  return { ok: true }
}

// The trainer's critique. Staff-only in the action AND in RLS (form_videos_update_staff);
// the client's own update policy deliberately cannot reach 'reviewed', so nobody can clear
// their own video out of the queue unread.
export async function reviewFormVideo(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can leave feedback.' }

  const parsed = formVideoReviewSchema.safeParse({
    id: formData.get('id'),
    trainerNote: formData.get('trainerNote'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('form_videos')
    .update({
      trainer_note: parsed.data.trainerNote,
      status: 'reviewed',
      reviewed_at: new Date().toISOString(),
      reviewed_by: ctx.profileId,
    })
    .eq('id', parsed.data.id)
    .select('tenant_id, client_id, assignment_id, exercise_name')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That video is not yours to review.' }

  const v = data[0]
  await notifyFormVideoReviewed({
    tenantId: v.tenant_id as string,
    clientId: v.client_id as string,
    assignmentId: v.assignment_id as string,
    exerciseName: v.exercise_name as string,
  })

  revalidatePath(`/dashboard/workouts/${v.assignment_id}`)
  revalidatePath('/dashboard/workouts')
  return { ok: 'Sent.' }
}

// A client withdraws a video of their own body.
//
// OBJECT FIRST, then the row — the opposite of what this did originally, and the reordering
// is the whole point. Deleting the row first meant that if the storage removal then failed,
// the only pointer to the file was already gone: an unreachable object nobody could ever
// find again, while the client had been told it was removed. For a video of someone's own
// body that is not a storage-cost bug, it is a promise quietly broken.
//
// So: fail loudly and leave the record alone. A client who is told "couldn't remove it" and
// still sees the video can try again, which is strictly better than a clean-looking UI over
// a file that is still there.
//
// The storage policy is also the authorisation gate here: form_videos_delete on
// storage.objects requires manages_client() on the path's client segment, so a trainer
// reaching this (they can READ the row) is refused by the remove and never gets to the
// delete below.
export async function deleteFormVideo(id: string): Promise<{ error?: string; ok?: boolean }> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'Sign in first.' }

  const supabase = await createClient()
  const { data: row } = await supabase
    .from('form_videos')
    .select('storage_path, assignment_id')
    .eq('id', id)
    .maybeSingle()
  if (!row) return { error: 'That video is not yours to remove.' }

  const path = row.storage_path as string
  const { error: rmErr } = await supabase.storage.from(FORM_VIDEO_BUCKET).remove([path])
  if (rmErr) {
    // Logged with the path because the row still exists and can be retried — but if this
    // ever starts happening, the path is what makes it diagnosable.
    console.error(`[form-videos] could not remove ${path}: ${rmErr.message}`)
    return { error: "Couldn't remove the video file. Try again in a moment." }
  }

  const { data: deleted, error } = await supabase
    .from('form_videos')
    .delete()
    .eq('id', id)
    .select('id')
  if (error) return { error: error.message }
  if (!deleted || deleted.length === 0) return { error: 'That video is not yours to remove.' }

  revalidatePath(`/dashboard/workouts/${row.assignment_id}`)
  revalidatePath('/dashboard/workouts')
  return { ok: true }
}
