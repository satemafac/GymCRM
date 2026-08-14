import type { createClient } from '@/lib/supabase/server'
import { toMuscles, type Muscle } from '@/lib/muscles'
import { STUDIO_TIME_ZONE } from '@/lib/utils'

type DB = Awaited<ReturnType<typeof createClient>>

export type ExerciseDetail = {
  id: string
  tenantId: string
  name: string
  category: string
  videoUrl: string | null
  notes: string | null
  primaryMuscles: Muscle[]
  secondaryMuscles: Muscle[]
}

export async function getExerciseDetail(db: DB, id: string): Promise<ExerciseDetail | null> {
  const { data } = await db
    .from('exercises')
    .select('id, tenant_id, name, category, video_url, notes, primary_muscles, secondary_muscles')
    .eq('id', id)
    .maybeSingle()
  if (!data) return null

  return {
    id: data.id as string,
    tenantId: data.tenant_id as string,
    name: data.name as string,
    category: data.category as string,
    videoUrl: (data.video_url ?? null) as string | null,
    notes: (data.notes ?? null) as string | null,
    primaryMuscles: toMuscles(data.primary_muscles as string[] | null),
    secondaryMuscles: toMuscles(data.secondary_muscles as string[] | null),
  }
}

// ---------------------------------------------------------------------------------------
// Metrics
//
// The five the trainer recognised from Hevy. Each collapses a session's sets to one number
// so it can be a point on a line — "am I getting stronger" answered five different ways,
// because the honest answer depends on how you train. A powerlifter watches Heaviest
// Weight; someone chasing hypertrophy watches Session Volume.

export const METRICS = [
  'heaviest_weight',
  'one_rep_max',
  'best_set_volume',
  'session_volume',
  'total_reps',
] as const

export type Metric = (typeof METRICS)[number]

export const METRIC_LABELS: Record<Metric, string> = {
  heaviest_weight: 'Heaviest Weight',
  one_rep_max: 'One Rep Max',
  best_set_volume: 'Best Set Volume',
  session_volume: 'Session Volume',
  total_reps: 'Total Reps',
}

/** Reps are a count; everything else is a weight in lb. Drives axis + value formatting. */
export const METRIC_UNIT: Record<Metric, 'lb' | 'reps'> = {
  heaviest_weight: 'lb',
  one_rep_max: 'lb',
  best_set_volume: 'lb',
  session_volume: 'lb',
  total_reps: 'reps',
}

export type LoggedSet = { reps: number | null; weightKg: number | null }

export type Session = {
  /** Calendar day in the studio's timezone — the x-axis unit. */
  day: string
  performedAt: string
  sets: LoggedSet[]
}

export type SessionPoint = Session & {
  value: number
  /** True when this session beat every session before it. Drives the PR badge. */
  isPr: boolean
}

// Epley. Estimating a true 1RM from a working set is inherently approximate, and every
// formula disagrees past ~10 reps; Epley is the one most lifting apps use, so a number here
// matches what a client sees elsewhere.
function estimateOneRepMax(weightKg: number, reps: number): number {
  if (reps <= 1) return weightKg
  return weightKg * (1 + reps / 30)
}

/**
 * Collapse one session's sets to a single number for the chosen metric, in kg (or reps).
 * Returns null when the session holds nothing the metric can measure — a bodyweight-only
 * session has no weight to chart, and plotting it as 0 would draw a cliff that never happened.
 */
export function metricValue(sets: LoggedSet[], metric: Metric): number | null {
  const withWeight = sets.filter(
    (s): s is { reps: number | null; weightKg: number } => s.weightKg != null,
  )

  switch (metric) {
    case 'heaviest_weight': {
      if (withWeight.length === 0) return null
      return Math.max(...withWeight.map((s) => s.weightKg))
    }
    case 'one_rep_max': {
      const scored = withWeight.map((s) => estimateOneRepMax(s.weightKg, s.reps ?? 1))
      return scored.length ? Math.max(...scored) : null
    }
    case 'best_set_volume': {
      const scored = withWeight.filter((s) => s.reps != null).map((s) => s.weightKg * s.reps!)
      return scored.length ? Math.max(...scored) : null
    }
    case 'session_volume': {
      const scored = withWeight.filter((s) => s.reps != null).map((s) => s.weightKg * s.reps!)
      return scored.length ? scored.reduce((a, b) => a + b, 0) : null
    }
    case 'total_reps': {
      const reps = sets.map((s) => s.reps).filter((r): r is number => r != null)
      return reps.length ? reps.reduce((a, b) => a + b, 0) : null
    }
  }
}

/**
 * Turn sessions into a chart series, marking personal records along the way.
 *
 * Sessions must arrive oldest-first. A PR is a strict improvement on everything before it,
 * so the very first session is never badged — calling a lifter's first ever set a "record"
 * makes the badge meaningless.
 */
export function buildSeries(sessions: Session[], metric: Metric): SessionPoint[] {
  const points: SessionPoint[] = []
  let best: number | null = null

  for (const session of sessions) {
    const value = metricValue(session.sets, metric)
    if (value == null) continue
    const isPr = best != null && value > best
    if (best == null || value > best) best = value
    points.push({ ...session, value, isPr })
  }
  return points
}

export type ExerciseSummary = {
  sessionCount: number
  totalSets: number
  /** Best-ever value per metric, in storage units (kg / reps). */
  bests: Record<Metric, number | null>
}

export function summarise(sessions: Session[]): ExerciseSummary {
  const bests = {} as Record<Metric, number | null>
  for (const metric of METRICS) {
    const values = sessions
      .map((s) => metricValue(s.sets, metric))
      .filter((v): v is number => v != null)
    bests[metric] = values.length ? Math.max(...values) : null
  }
  return {
    sessionCount: sessions.length,
    totalSets: sessions.reduce((n, s) => n + s.sets.length, 0),
    bests,
  }
}

// ---------------------------------------------------------------------------------------

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: STUDIO_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * Every session this client has done of this exercise, oldest first.
 *
 * Grouped by calendar day rather than by assignment: two workouts on the same day that both
 * include bench are one bench session to a lifter, and charting them as two points would
 * show a phantom dip.
 */
export async function getExerciseSessions(
  db: DB,
  opts: { tenantId: string; clientId: string; exerciseId: string; limit?: number },
): Promise<Session[]> {
  const { data } = await db
    .from('logged_sets')
    .select('reps, weight_kg, performed_at, workout_assignments!inner(client_id)')
    .eq('tenant_id', opts.tenantId)
    .eq('exercise_id', opts.exerciseId)
    .eq('workout_assignments.client_id', opts.clientId)
    .eq('completed', true)
    // Working sets only. A warm-up is real training history but it is not what progress is
    // measured on — counting a 45lb ramp-up set would drag session volume and total reps
    // around for reasons that have nothing to do with getting stronger.
    // Everything except warm-ups. A drop set and a set taken to failure ARE work — they are
    // the hardest sets in the session — so excluding them would delete a client's best effort
    // from their own PRs. Only the ramp-up sets are noise.
    .neq('set_type', 'warmup')
    .order('performed_at', { ascending: true })
    .limit(opts.limit ?? 2000)

  const byDay = new Map<string, Session>()
  for (const row of data ?? []) {
    const performedAt = row.performed_at as string
    const day = dayFormatter.format(new Date(performedAt))
    let session = byDay.get(day)
    if (!session) {
      session = { day, performedAt, sets: [] }
      byDay.set(day, session)
    }
    session.performedAt = performedAt
    session.sets.push({
      reps: row.reps === null ? null : Number(row.reps),
      weightKg: row.weight_kg === null ? null : Number(row.weight_kg),
    })
  }

  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day))
}
