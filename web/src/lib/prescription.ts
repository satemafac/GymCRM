// What a workout row prescribes beyond sets × reps (O9, step 1; 20261119000001): a tempo, an
// intensity as a percentage of the client's max, and a target RPE — the three his periodization
// spec (docs/periodization-spec.md) writes on every row. Pure, so verify:prescription holds the
// rules the builder's form, the actions and the player share.

import { LB_PER_KG } from '@/lib/units'

/**
 * The tempo input's `pattern`: four counts, digits or X, dashes optional ("3-1-X-0", "31x0").
 * Lets the phone refuse a bad tempo before the round trip, because a refused action resets the
 * form and would wipe the sets and reps typed beside it.
 */
export const TEMPO_PATTERN = '[0-9Xx](-?[0-9Xx]){3}'

/**
 * A tempo as stored: "3-1-x-0", "31X0" and " 3-1-X-0 " all become "3-1-X-0". Blank is null (no
 * tempo); anything else is `undefined`, which callers treat as refused. The SQL check holds the
 * stored form, so this is the one place a typed tempo is understood.
 */
export function normaliseTempo(input: string | null | undefined): string | null | undefined {
  const raw = (input ?? '').trim().toUpperCase()
  if (raw === '') return null
  const m = raw.match(/^([0-9X])-?([0-9X])-?([0-9X])-?([0-9X])$/)
  if (!m) return undefined
  return m.slice(1, 5).join('-')
}

/** How far back the client's max is read from — the SQL's `interval '90 days'`. */
export const MAX_WINDOW_DAYS = 90

/**
 * A percentage of a max, as a load to put on the bar: rounded to 5 lb, because plates come in
 * 2.5 lb pairs and dumbbells in fives, and "≈ 163 lb" is a number nobody can load. Null when it
 * rounds to nothing.
 */
export function targetLoadLb(intensityPct: number, maxKg: number): number | null {
  const lb = Math.round((maxKg * LB_PER_KG * intensityPct) / 100 / 5) * 5
  return lb > 0 ? lb : null
}

/** 8 → "8", 8.5 → "8.5", 72.5 → "72.5". */
export function formatHalf(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

export type Prescription = {
  intensityPct: number | null
  rpe: number | null
  tempo: string | null
}

/**
 * The prescription as words, in the order it is read in the gym: how heavy, how hard, how fast.
 * With the client's max, the percentage carries its load ("75% of max ≈ 165 lb"); without one —
 * a new client, or a lift not done in 90 days — the percentage and the RPE stand alone, which is
 * what his spec asks a new client to see.
 */
export function prescriptionParts(p: Prescription, maxKg?: number | null): string[] {
  const parts: string[] = []
  if (p.intensityPct != null) {
    const load = maxKg != null && maxKg > 0 ? targetLoadLb(p.intensityPct, maxKg) : null
    parts.push(`${formatHalf(p.intensityPct)}% of max${load != null ? ` ≈ ${load} lb` : ''}`)
  }
  if (p.rpe != null) parts.push(`RPE ${formatHalf(p.rpe)}`)
  if (p.tempo) parts.push(`Tempo ${p.tempo}`)
  return parts
}
