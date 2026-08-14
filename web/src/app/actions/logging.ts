'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'

export type LogResult = { ok: true } | { ok: false; error: string; retryable: boolean }

// NOT exported, and it must stay that way. A 'use server' module may only export async
// functions: exporting this array made the whole module throw at load on the server, so every
// logSet POST answered 500 and no set could reach the database from the moment set types
// shipped. Types are fine — they are erased before the check ever runs.
//
// It fails only in the server graph at runtime, so `pnpm build` is clean, every suite is
// green, and the client degrades quietly into the offline outbox: the client sees "saved on
// this phone — syncing…" forever. Nothing short of driving the deployed app finds this.
const SET_TYPES = ['working', 'warmup', 'drop', 'failure'] as const
export type SetType = (typeof SET_TYPES)[number]

export type SetPayload = {
  assignmentId: string
  exerciseId: string
  /** Client-generated idempotency key. Unique per (assignment, set) — replaying is safe. */
  clientSetId: string
  setNumber: number
  reps: number | null
  weightKg: number | null
  /** Rate of perceived exertion, 6–10 in half steps. Optional. */
  rpe: number | null
  /** Only 'working' counts toward volume, PRs and training balance. */
  setType: SetType
  completed: boolean
}

// Record one set.
//
// Idempotent by construction: (assignment_id, client_set_id) is unique, and the client
// generates client_set_id before the request leaves the phone. A set logged offline,
// queued, and replayed three times on reconnect lands exactly once — and an edit to the
// same set overwrites rather than duplicating.
export async function logSet(payload: SetPayload): Promise<LogResult> {
  const ctx = await getSessionContext()
  // A failed auth check is NOT retryable: replaying it forever would pin a dead item at
  // the head of the outbox and block every set behind it.
  if (!ctx?.active) return { ok: false, error: 'Sign in to log sets.', retryable: false }

  if (!payload.assignmentId || !payload.exerciseId || !payload.clientSetId) {
    return { ok: false, error: 'Incomplete set.', retryable: false }
  }
  if (!Number.isInteger(payload.setNumber) || payload.setNumber < 1) {
    return { ok: false, error: 'Bad set number.', retryable: false }
  }
  // An outbox item written by an older build has no setType; treat it as a working set
  // rather than rejecting it, or an offline queue would strand sets across a deploy.
  const setType: SetType = SET_TYPES.includes(payload.setType) ? payload.setType : 'working'
  // Out-of-range RPE is dropped rather than refused — it is an optional note, and losing the
  // whole set over a stray digit would be the wrong trade.
  const rpe =
    payload.rpe != null && payload.rpe >= 1 && payload.rpe <= 10 ? payload.rpe : null

  const supabase = await createClient()

  // RLS decides whether this caller may write to the assignment; we read it first only to
  // get the tenant, and to turn "not yours" into a clear message rather than a policy error.
  const { data: assignment } = await supabase
    .from('workout_assignments')
    .select('id, tenant_id, status')
    .eq('id', payload.assignmentId)
    .maybeSingle()
  if (!assignment) return { ok: false, error: 'Workout not found.', retryable: false }

  const { error } = await supabase.from('logged_sets').upsert(
    {
      tenant_id: assignment.tenant_id,
      assignment_id: payload.assignmentId,
      exercise_id: payload.exerciseId,
      client_set_id: payload.clientSetId,
      set_number: payload.setNumber,
      reps: payload.reps,
      weight_kg: payload.weightKg,
      rpe,
      set_type: setType,
      completed: payload.completed,
    },
    { onConflict: 'assignment_id,client_set_id' },
  )
  // Network/database faults are worth retrying; a rejected write (RLS, constraint) is not.
  //
  // The distinction has to be made from the code, because PostgREST returns BOTH as a
  // returned error rather than a throw. Flagging everything non-retryable meant a pooler
  // hiccup or a statement timeout dropped the set on the floor: the caller skips the outbox,
  // the tick is already green from the optimistic update, and the set is simply gone on
  // reload. Default to retryable and name the genuinely permanent classes instead — losing a
  // client's set is far worse than an outbox entry that retries a few times and gives up.
  //
  // 42501 insufficient_privilege (RLS) · 23xxx integrity constraint · 22xxx data exception ·
  // PGRST* schema-cache/shape errors, which is what a deploy landing ahead of its migration
  // looks like — retrying cannot fix any of them.
  if (error) {
    const code = error.code ?? ''
    const permanent =
      code === '42501' ||
      code.startsWith('23') ||
      code.startsWith('22') ||
      code.startsWith('PGRST')
    return { ok: false, error: error.message, retryable: !permanent }
  }

  // First set logged moves the workout out of "to do" on the trainer's side.
  if (assignment.status === 'assigned') {
    await supabase
      .from('workout_assignments')
      .update({ status: 'in_progress' })
      .eq('id', payload.assignmentId)
  }

  revalidatePath(`/dashboard/workouts/${payload.assignmentId}`)
  return { ok: true }
}

export async function finishWorkout(
  assignmentId: string,
  note: string,
): Promise<{ error?: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'Sign in first.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('workout_assignments')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
      client_note: note.trim() || null,
    })
    .eq('id', assignmentId)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'Workout not found.' }

  revalidatePath(`/dashboard/workouts/${assignmentId}`)
  revalidatePath('/dashboard/workouts')
  revalidatePath('/dashboard')
  return {}
}
