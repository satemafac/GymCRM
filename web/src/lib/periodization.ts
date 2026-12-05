// The progression engine (O9): his periodization models as fixed tables, applied week by week to a
// program whose week 1 he wrote. Pure and deterministic — the same model and length always give the
// same numbers — so the preview he reads is exactly what Apply writes, and verify:periodization holds
// every rule to his own examples. Source: docs/periodization-spec.md §1–§2, with his answers in §5.5:
//
//   1. Linear is 4×10 @ 70% → 4×6 @ 80% → 4×3 @ 90%.
//   2. Block: a deload every 4th week; a block is at least 3 weeks (peaking aside).
//   3. Peaking is about 2 weeks: volume down 30–70% (we take half), intensity up.
//   4. Accessories: 10–15% lighter (we take 12.5%), 2–4 more reps (we take 3).
//   5. Ranges climb across a phase: reps from the high end to the low, intensity from low to high.
//   6. Triphasic's taper is that peaking phase.
//
// And from his email of 2026-12-02: max strength is 1–3 reps @ 88–95%, and a block runs 8 weeks by
// default, so the deload lands in week 4 (3 accumulation, deload, 2 max strength, 2 peaking).
//
// Wave loading (per-set prescriptions) and conjugate (exercise rotation) are not here; see §5.3.

export type ModelKey = 'linear' | 'reverse_linear' | 'block' | 'triphasic' | 'wup' | 'step' | 'dup'

export const MODELS: { key: ModelKey; label: string; summary: string }[] = [
  { key: 'linear', label: 'Linear', summary: 'Three equal stages: 4×10 @ 70% → 4×6 @ 80% → 4×3 @ 90%.' },
  { key: 'reverse_linear', label: 'Reverse linear', summary: 'Linear inverted: 4×6–4 @ 85% → 4×10–8 @ 75% → 4×15–12 @ 65%.' },
  { key: 'block', label: 'Block', summary: 'Accumulation, then max strength, then a 2-week peak; a deload every 4th week.' },
  { key: 'triphasic', label: 'Triphasic', summary: 'Eccentric, isometric and concentric blocks, then a 2-week peak.' },
  { key: 'wup', label: 'Weekly undulating', summary: 'Volume, moderate and heavy weeks in turn, +2.5% each round (up to 95%).' },
  { key: 'step', label: 'Step loading (3:1)', summary: 'Three building weeks, then a deload, repeated.' },
  { key: 'dup', label: 'Daily undulating', summary: 'Hypertrophy, power and strength days each week, +2% a week (up to 95%).' },
]

/** One row's numbers for one week (and, for daily undulating, one day). */
export type Rx = {
  phase: string
  sets: number
  /** A single number — the engine has already climbed the range. Text, as the column stores reps. */
  reps: string
  intensityPct: number
  rpe: number
  restSeconds: number
  tempo: string
  deload: boolean
}

/** A phase as the tables write it: ranges as [start, end], so reps run high → low, % low → high. */
type Phase = {
  name: string
  sets: number
  reps: [number, number]
  pct: [number, number]
  rpe: [number, number]
  rest: number
  tempo: string
}

const P = (name: string, sets: number, reps: [number, number], pct: [number, number], rpe: [number, number], rest: number, tempo: string): Phase => ({
  name, sets, reps, pct, rpe, rest, tempo,
})

// His tables (§2), with rest and RPE from the §1 phase table where §2 is silent.
const LINEAR = [
  P('Hypertrophy', 4, [10, 10], [70, 70], [7, 8], 120, '3-0-1-0'),
  P('Basic strength', 4, [6, 6], [80, 80], [8, 8.5], 210, '2-0-1-0'),
  P('Max strength', 4, [3, 3], [90, 90], [8.5, 9.5], 300, '2-0-X-0'),
]
const REVERSE_LINEAR = [
  P('Strength', 4, [6, 4], [85, 85], [8.5, 9], 240, '2-0-X-0'),
  P('Hypertrophy', 4, [10, 8], [75, 75], [7.5, 8.5], 120, '3-0-1-0'),
  P('Endurance', 4, [15, 12], [65, 65], [7, 8], 60, '2-0-1-0'),
]
const ACCUMULATION = P('Accumulation', 4, [10, 8], [70, 75], [7, 8.5], 120, '3-0-1-0')
// Max strength is his phase table's 1–3 reps @ 88–95% (his email of 2026-12-02), not the block
// example's 4×3–5 @ 83–90%, so the spreadsheet and the app agree. Four sets, inside its 3–6.
const TRANSMUTATION = P('Max strength', 4, [3, 1], [88, 95], [8.5, 9.5], 300, '2-0-X-0')
const ECCENTRIC = P('Triphasic: eccentric', 4, [4, 4], [78, 82], [8, 8], 210, '5-0-1-0')
const ISOMETRIC = P('Triphasic: isometric', 4, [4, 4], [80, 85], [8, 8], 210, '2-4-1-0')
const CONCENTRIC = P('Triphasic: concentric', 3, [3, 3], [85, 90], [8, 9], 240, '1-0-X-0')
const PEAK = (prevSets: number) => P('Peaking', peakSets(prevSets), [2, 1], [92, 96], [9, 9.5], 300, '2-0-X-0')
const WUP = [
  P('Volume week', 4, [10, 10], [70, 70], [7.5, 7.5], 120, '3-0-1-0'),
  P('Moderate week', 4, [6, 6], [80, 80], [8, 8], 180, '2-0-1-0'),
  P('Heavy week', 5, [3, 3], [88, 88], [9, 9], 240, '2-0-X-0'),
]
const STEP = [
  P('Step 1', 3, [8, 8], [75, 75], [7, 7], 120, '2-0-1-0'),
  P('Step 2', 4, [8, 8], [77.5, 77.5], [7.5, 7.5], 120, '2-0-1-0'),
  P('Step 3', 4, [8, 8], [80, 80], [8, 8], 120, '2-0-1-0'),
]
const STEP_DELOAD = P('Deload', 2, [6, 6], [65, 65], [5, 5], 90, '2-0-1-0')
const DUP = [
  P('Hypertrophy day', 4, [10, 8], [72, 72], [8, 8], 120, '3-0-1-0'),
  P('Power day', 5, [3, 3], [65, 65], [6.5, 6.5], 150, '1-0-X-0'),
  P('Strength day', 4, [4, 4], [84, 84], [8.5, 8.5], 240, '2-0-X-0'),
]

export const PEAK_WEEKS = 2
export const DELOAD_EVERY = 4
export const ACCESSORY_LIGHTER = 0.125
export const ACCESSORY_EXTRA_REPS = 3
export const WUP_CYCLE_STEP = 2.5
export const DUP_WEEKLY_STEP = 2
/**
 * The weekly and per-round additions stop here. His tables are written for 8–12 week blocks; run
 * longer, "+2.5% each round" reaches 100% of max for sets of 3 by week 18. Past 95% the client
 * needs a new max tested, not more percent. Peaking's own 96% is a phase value, not an addition.
 */
export const BUMP_CEILING = 95

/** Half of the volume, never below one set: "volume decreases by about 30–70%". */
export function peakSets(prevSets: number): number {
  return Math.max(1, Math.round(prevSets * 0.5))
}

const half = (n: number) => Math.round(n * 2) / 2

/** Week k (1-based) of a K-week phase: reps high → low, % and RPE low → high, by equal steps. */
function climb(p: Phase, k: number, K: number, bump = 0): Omit<Rx, 'deload'> {
  const t = K <= 1 ? 0 : (k - 1) / (K - 1)
  return {
    phase: p.name,
    sets: p.sets,
    reps: String(Math.round(p.reps[0] + (p.reps[1] - p.reps[0]) * t)),
    intensityPct: bump > 0
      ? Math.min(half(p.pct[0] + (p.pct[1] - p.pct[0]) * t + bump), Math.max(BUMP_CEILING, p.pct[1]))
      : half(p.pct[0] + (p.pct[1] - p.pct[0]) * t),
    rpe: half(p.rpe[0] + (p.rpe[1] - p.rpe[0]) * t),
    restSeconds: p.rest,
    tempo: p.tempo,
  }
}

/** Split n weeks into `parts` stages as evenly as possible, earlier stages taking the remainder. */
export function splitEvenly(n: number, parts: number): number[] {
  return Array.from({ length: parts }, (_, i) => Math.floor(n / parts) + (i < n % parts ? 1 : 0))
}

/** Weeks of each stage in order, as a flat list of { phase, k, K } per week. */
function stages(phases: Phase[], lengths: number[]): { phase: Phase; k: number; K: number }[] {
  return phases.flatMap((phase, i) => Array.from({ length: lengths[i] }, (_, j) => ({ phase, k: j + 1, K: lengths[i] })))
}

/** The one-week reset: half the sets (at least 2), 85% of the previous intensity, RPE 5. */
function deloadOf(prev: Omit<Rx, 'deload'>): Rx {
  return { ...prev, phase: 'Deload', sets: Math.max(2, Math.round(prev.sets * 0.5)), intensityPct: half(prev.intensityPct * 0.85), rpe: 5, restSeconds: 120, tempo: '2-0-1-0', deload: true }
}

/**
 * Which weeks of a block program are deloads: every 4th week, never inside the final peak (a reset
 * in the last fortnight would undo it). §2 adds deloads only from 8 weeks; shorter programs get none.
 */
export function blockDeloads(weeks: number): number[] {
  if (weeks < 8) return []
  const out: number[] = []
  for (let w = DELOAD_EVERY; w <= weeks - PEAK_WEEKS; w += DELOAD_EVERY) out.push(w)
  return out
}

/** The primary rows' numbers for every week (week 1 first). Daily undulating varies by day: see planDays. */
export function planWeeks(model: Exclude<ModelKey, 'dup'>, weeks: number): Rx[] {
  if (weeks < 1) return []
  switch (model) {
    case 'linear':
    case 'reverse_linear': {
      const phases = model === 'linear' ? LINEAR : REVERSE_LINEAR
      return stages(phases, splitEvenly(weeks, 3)).map(({ phase, k, K }) => ({ ...climb(phase, k, K), deload: false }))
    }
    case 'block': {
      const deloads = new Set(blockDeloads(weeks))
      const peak = weeks >= 6 ? PEAK_WEEKS : 0
      const work = weeks - peak - deloads.size
      const acc = Math.max(Math.min(work, 3), Math.round((work * 50) / 85))
      const trans = work - acc
      const out: Rx[] = []
      let a = 0
      let t = 0
      for (let w = 1; w <= weeks - peak; w++) {
        if (deloads.has(w)) {
          out.push(deloadOf(out[out.length - 1]))
        } else if (a < acc) {
          out.push({ ...climb(ACCUMULATION, ++a, acc), deload: false })
        } else {
          out.push({ ...climb(TRANSMUTATION, ++t, trans), deload: false })
        }
      }
      const before = [...out].reverse().find((r) => !r.deload)?.sets ?? ACCUMULATION.sets
      for (let k = 1; k <= peak; k++) out.push({ ...climb(PEAK(before), k, peak), deload: false })
      return out
    }
    case 'triphasic': {
      const peak = weeks >= 6 ? PEAK_WEEKS : 0
      const out = stages([ECCENTRIC, ISOMETRIC, CONCENTRIC], splitEvenly(weeks - peak, 3)).map(({ phase, k, K }) => ({ ...climb(phase, k, K), deload: false }))
      for (let k = 1; k <= peak; k++) out.push({ ...climb(PEAK(CONCENTRIC.sets), k, peak), deload: false })
      return out
    }
    case 'wup':
      return Array.from({ length: weeks }, (_, i) => ({ ...climb(WUP[i % 3], 1, 1, Math.floor(i / 3) * WUP_CYCLE_STEP), deload: false }))
    case 'step':
      return Array.from({ length: weeks }, (_, i) =>
        i % 4 === 3 ? { ...climb(STEP_DELOAD, 1, 1), deload: true } : { ...climb(STEP[i % 4], 1, 1), deload: false },
      )
  }
}

/** Daily undulating: day slot d (0 = the first training day of the week) in week w, +2% a week. */
export function planDays(weeks: number, daySlots: number): Rx[][] {
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: daySlots }, (_, d) => {
      const p = DUP[d % 3]
      return { ...climb(p, w + 1, weeks, w * DUP_WEEKLY_STEP), deload: false }
    }),
  )
}

/** An accessory row's numbers from the primary's: 12.5% lighter, 3 more reps, same sets and RPE. */
export function accessoryOf(primary: Rx): Rx {
  return {
    ...primary,
    reps: String(Number(primary.reps) + ACCESSORY_EXTRA_REPS),
    intensityPct: half(primary.intensityPct * (1 - ACCESSORY_LIGHTER)),
  }
}

/** The whole program: every week × every day slot, primary and accessory. What Apply writes. */
export type PlanCell = { week: number; slot: number; primary: Rx; accessory: Rx }

export function buildPlan(model: ModelKey, weeks: number, daySlots: number): PlanCell[] {
  const slots = Math.max(1, daySlots)
  const grid: Rx[][] = model === 'dup' ? planDays(weeks, slots) : planWeeks(model, weeks).map((rx) => Array(slots).fill(rx))
  return grid.flatMap((row, w) => row.map((primary, slot) => ({ week: w + 1, slot, primary, accessory: accessoryOf(primary) })))
}

/** "4 × 10 @ 70%" — the preview's shorthand. */
export function rxShort(rx: Rx): string {
  return `${rx.sets} × ${rx.reps} @ ${Number.isInteger(rx.intensityPct) ? rx.intensityPct : rx.intensityPct.toFixed(1)}%`
}
