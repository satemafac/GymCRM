// A client's maxes, as the trainer entered them (20261206000001): his spreadsheet's "Current maxes"
// in the app. A row's % of max is a percentage of these when there is one (estimated_maxes), so a
// new client's program reads in pounds from the first day rather than once they have logged sets.
import type { createClient } from '@/lib/supabase/server'
import { LB_PER_KG } from '@/lib/units'

type Db = Awaited<ReturnType<typeof createClient>>

export type ClientMax = {
  id: string
  exerciseId: string
  exerciseName: string
  maxKg: number
  /** A calendar day ('2026-11-03'), or null when he didn't say. */
  testedOn: string | null
}

/** In pounds to the half: a 227.5 lb max stays 227.5 through its trip to kg and back. */
export function maxLb(kg: number): number {
  return Math.round(kg * LB_PER_KG * 2) / 2
}

/** "225", "227.5". */
export function maxLbText(kg: number): string {
  const lb = maxLb(kg)
  return Number.isInteger(lb) ? String(lb) : lb.toFixed(1)
}

/** One client's maxes, by lift name. RLS decides who may read them: staff, the client, a guardian. */
export async function getClientMaxes(db: Db, tenantId: string, clientId: string): Promise<ClientMax[]> {
  const { data, error } = await db
    .from('client_maxes')
    .select('id, exercise_id, max_kg, tested_on, exercises(name)')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
  if (error) throw new Error(`client_maxes: ${error.message}`)
  type Row = { id: string; exercise_id: string; max_kg: number | string; tested_on: string | null; exercises: { name: string } | { name: string }[] | null }
  return ((data ?? []) as Row[])
    .map((r) => {
      const ex = Array.isArray(r.exercises) ? r.exercises[0] : r.exercises
      return { id: r.id, exerciseId: r.exercise_id, exerciseName: ex?.name ?? 'Exercise', maxKg: Number(r.max_kg), testedOn: r.tested_on }
    })
    .sort((a, b) => a.exerciseName.localeCompare(b.exerciseName, 'en'))
}
