'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { buildPlan, MODELS, type ModelKey } from '@/lib/periodization'

export type ActionState = { error?: string; ok?: string } | undefined

const schema = z.object({
  programId: z.string().uuid('Missing program'),
  model: z.enum(MODELS.map((m) => m.key) as [ModelKey, ...ModelKey[]], { message: 'Pick a model' }),
})

/**
 * Progress a program from its week 1 (O9): weeks 2–N become copies of week 1, and every row in
 * every week gets its week's numbers. The plan is worked out HERE from the model and the program —
 * never taken from the browser — by the same engine the preview shows (lib/periodization), and
 * written in one transaction by apply_progression (20261126000002).
 */
export async function applyProgression(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can change programs.' }

  const parsed = schema.safeParse({ programId: formData.get('programId'), model: formData.get('model') })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { programId, model } = parsed.data

  const supabase = await createClient()
  const [{ data: program }, { data: week1 }] = await Promise.all([
    supabase.from('programs').select('id, weeks, kind').eq('id', programId).maybeSingle(),
    supabase.from('program_workouts').select('day').eq('program_id', programId).eq('week', 1),
  ])
  if (!program || program.kind !== 'calendar') return { error: 'That program is no longer here.' }
  const days = new Set((week1 ?? []).map((r) => r.day as number))
  if (days.size === 0) return { error: "Put week 1's workouts on the program first." }

  const weeks = program.weeks as number
  const plan = buildPlan(model, weeks, days.size)
  const { data: made, error } = await supabase.rpc('apply_progression', { _program: programId, _plan: plan })
  if (error) return { error: error.message }

  revalidatePath(`/dashboard/programs/${programId}`)
  const label = MODELS.find((m) => m.key === model)!.label
  return {
    ok: weeks > 1
      ? `${label}: weeks 1–${weeks} set, ${made} workout${made === 1 ? '' : 's'} written for weeks 2–${weeks}.`
      : `${label}: week 1 set.`,
  }
}
