import type { createClient } from '@/lib/supabase/server'
import { toMuscles, type Muscle } from '@/lib/muscles'
import { STUDIO_TIME_ZONE } from '@/lib/utils'

type DB = Awaited<ReturnType<typeof createClient>>

// Training load: what a client has actually been training, and how consistently.
//
// Both answers come from `logged_sets` rows we already collect — crossed with the muscle
// data on each exercise for the balance view, and with the calendar for the streak. No new
// tables, no new client input.

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: STUDIO_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** "YYYY-MM-DD" for an instant, in the studio's timezone. */
export function studioDay(iso: string | Date): string {
  return dayFormatter.format(typeof iso === 'string' ? new Date(iso) : iso)
}

/** Shift a "YYYY-MM-DD" by whole days without touching Date arithmetic across a DST edge. */
export function addDays(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + delta)
  return dt.toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------------------------
// Muscle balance

export type MuscleLoad = {
  muscle: Muscle
  /** Fractional set count — see the comment on countSets for why secondaries score 0.5. */
  sets: number
}

// A set of an exercise counts 1.0 toward each muscle it primarily trains and 0.5 toward each
// muscle it assists. That fractional convention is what strength coaches use when auditing
// weekly volume: counting a bench press as a full set of triceps overstates it, counting it
// as none pretends the triceps did nothing.
//
// Warm-up, drop and failure sets are excluded (see fetchSets): this counts WORKING sets, so
// the number means "hard sets" rather than "times you picked something up".
const PRIMARY_WEIGHT = 1
const SECONDARY_WEIGHT = 0.5

type SetRow = {
  performed_at: string
  reps: number | null
  weight_kg: number | null
  exercises: { primary_muscles: string[] | null; secondary_muscles: string[] | null } | null
}

async function fetchSets(
  db: DB,
  opts: { tenantId: string; clientId: string; since?: string; limit?: number },
): Promise<SetRow[]> {
  let q = db
    .from('logged_sets')
    .select(
      'performed_at, reps, weight_kg, exercises!inner(primary_muscles, secondary_muscles), workout_assignments!inner(client_id)',
    )
    .eq('tenant_id', opts.tenantId)
    .eq('workout_assignments.client_id', opts.clientId)
    .eq('completed', true)
    // Working sets only — see the note in exercise-stats. This is what lets the balance
    // card drop its "warm-ups included" disclaimer.
    // Excludes warm-ups only. Drop sets and sets to failure count as work — see exercise-stats.ts.
    .neq('set_type', 'warmup')
    .order('performed_at', { ascending: true })
    .limit(opts.limit ?? 5000)

  if (opts.since) q = q.gte('performed_at', `${opts.since}T00:00:00Z`)

  const { data } = await q
  return (data ?? []) as unknown as SetRow[]
}

/**
 * Sets per muscle group over a window, heaviest first.
 *
 * This is the programming-audit view: it makes "42 sets of quads, 6 of hamstrings" visible
 * at a glance, which is the kind of imbalance that is invisible workout-by-workout.
 */
export async function getMuscleBalance(
  db: DB,
  opts: { tenantId: string; clientId: string; since?: string },
): Promise<{ load: MuscleLoad[]; totalSets: number }> {
  const rows = await fetchSets(db, opts)
  const tally = new Map<Muscle, number>()

  for (const row of rows) {
    for (const m of toMuscles(row.exercises?.primary_muscles)) {
      tally.set(m, (tally.get(m) ?? 0) + PRIMARY_WEIGHT)
    }
    for (const m of toMuscles(row.exercises?.secondary_muscles)) {
      tally.set(m, (tally.get(m) ?? 0) + SECONDARY_WEIGHT)
    }
  }

  const load = [...tally.entries()]
    .map(([muscle, sets]) => ({ muscle, sets }))
    .sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle))

  return { load, totalSets: rows.length }
}

// ---------------------------------------------------------------------------------------
// Consistency + duration

export type TrainingDay = {
  day: string
  sets: number
  /** Minutes from the first to the last set that day; null when only one set was logged. */
  minutes: number | null
}

export type Consistency = {
  days: TrainingDay[]
  /** Consecutive days with training, counting back from `today`. */
  currentStreak: number
  longestStreak: number
  /** Days trained in the window, and the window length. */
  daysTrained: number
  windowDays: number
}

/**
 * Per-day training activity, plus streaks.
 *
 * A "streak" counts consecutive calendar days trained. Rest days are part of training, so a
 * long streak is not automatically the goal — this exists because seeing the gaps is what
 * makes a client (and their trainer) notice a fortnight quietly disappearing.
 */
export async function getConsistency(
  db: DB,
  opts: { tenantId: string; clientId: string; today: string; windowDays?: number },
): Promise<Consistency> {
  const windowDays = opts.windowDays ?? 84 // 12 weeks reads well as a heatmap
  const since = addDays(opts.today, -(windowDays - 1))
  const rows = await fetchSets(db, { ...opts, since })

  const byDay = new Map<string, { sets: number; first: number; last: number }>()
  for (const row of rows) {
    const day = studioDay(row.performed_at)
    const t = new Date(row.performed_at).getTime()
    const cur = byDay.get(day)
    if (!cur) byDay.set(day, { sets: 1, first: t, last: t })
    else {
      cur.sets++
      cur.first = Math.min(cur.first, t)
      cur.last = Math.max(cur.last, t)
    }
  }

  const days: TrainingDay[] = []
  for (let i = 0; i < windowDays; i++) {
    const day = addDays(since, i)
    const hit = byDay.get(day)
    days.push({
      day,
      sets: hit?.sets ?? 0,
      minutes: hit && hit.last > hit.first ? Math.round((hit.last - hit.first) / 60000) : null,
    })
  }

  // Current streak walks back from today. Today itself not being trained yet shouldn't break
  // a streak at 9am, so an untrained *today* is skipped rather than counted as a miss.
  let currentStreak = 0
  for (let i = days.length - 1; i >= 0; i--) {
    const trained = days[i].sets > 0
    if (!trained && i === days.length - 1) continue
    if (!trained) break
    currentStreak++
  }

  let longestStreak = 0
  let run = 0
  for (const d of days) {
    run = d.sets > 0 ? run + 1 : 0
    if (run > longestStreak) longestStreak = run
  }

  return {
    days,
    currentStreak,
    longestStreak,
    daysTrained: days.filter((d) => d.sets > 0).length,
    windowDays,
  }
}

/** Minutes from first to last logged set of an assignment; null if it can't be known. */
export async function getSessionMinutes(db: DB, assignmentId: string): Promise<number | null> {
  const { data } = await db
    .from('logged_sets')
    .select('performed_at')
    .eq('assignment_id', assignmentId)
    .eq('completed', true)
    .order('performed_at', { ascending: true })

  const times = (data ?? []).map((r) => new Date(r.performed_at as string).getTime())
  if (times.length < 2) return null
  const minutes = Math.round((times[times.length - 1] - times[0]) / 60000)
  return minutes > 0 ? minutes : null
}
