import 'server-only'
import type { createClient } from '@/lib/supabase/server'
import { notifyWorkoutCompleted } from '@/lib/notifications'

type DB = Awaited<ReturnType<typeof createClient>>

/**
 * Finish a workout as the signed-in client, then tell the trainer (O21).
 *
 * The body of the finishWorkout action, kept out of the 'use server' module so a suite can run it
 * as the real client (verify:workout-done), as booking-cancel.ts is for cancellations. `db` is the
 * caller's own client: RLS decides whose workout it is.
 *
 * Only the moment it BECOMES finished counts. A second tap, a retry or a back-button resubmit
 * finds it already done and returns quietly, so he hears once — the update is filtered on
 * `status <> 'completed'`, which makes the change and the decision one statement.
 */
export async function finishWorkoutAndNotify(
  db: DB,
  assignmentId: string,
  note: string,
): Promise<{ error?: string }> {
  const { data, error } = await db
    .from('workout_assignments')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
      client_note: note.trim() || null,
    })
    .eq('id', assignmentId)
    .neq('status', 'completed')
    .select('id, tenant_id, client_id, title')
  if (error) return { error: error.message }

  const row = data?.[0] as { id: string; tenant_id: string; client_id: string; title: string } | undefined
  if (!row) {
    const { data: existing } = await db.from('workout_assignments').select('status').eq('id', assignmentId).maybeSingle()
    return existing?.status === 'completed' ? {} : { error: 'Workout not found.' }
  }

  await notifyWorkoutCompleted({
    tenantId: row.tenant_id,
    clientId: row.client_id,
    assignmentId: row.id,
    title: row.title,
  })
  return {}
}
