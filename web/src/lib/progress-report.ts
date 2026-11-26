// Progress reports for online clients (O31, 20261126000001) — pure: the period, the words, and the
// summaries of what `progress_report_data` returns. verify:progress-reports holds these to the SQL.
//
// "In addition to measurements, I would like to show strength increases (for example, displaying a
// progression from a 135 lb bench press to 200 lbs over 4 months)" — his reply, 2026-11-25.

import { LB_PER_KG } from '@/lib/units'

/** A report is due this long after the last one (or after their first workout): SQL `_today - 90`. */
export const REPORT_EVERY_DAYS = 90
/** …if they trained in this many days: SQL `_today - 45`. A lapsed client isn't nagged about. */
export const ACTIVE_DAYS = 45
/** The default period: this month and the three before it, "every 3–4 months". */
export const DEFAULT_MONTHS = 4
export const PERIOD_CHOICES = [3, 4, 6, 12] as const

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export type ReportLift = {
  exerciseId: string
  name: string
  sessions: number
  months: { month: string; bestKg: number; e1rmKg: number }[]
}
export type ReportMeasure = { prompt: string; first: number; firstOn: string; last: number; lastOn: string; answers: number }
export type ReportData = { workouts: { completed: number; scheduled: number }; lifts: ReportLift[]; measures: ReportMeasure[] }

/** The jsonb from progress_report_data, typed — numerics may arrive as strings. */
export function readReportData(raw: unknown): ReportData {
  const r = (raw ?? {}) as Record<string, unknown>
  const w = (r.workouts ?? {}) as Record<string, unknown>
  const lifts = ((r.lifts ?? []) as Record<string, unknown>[]).map((l) => ({
    exerciseId: String(l.exercise_id),
    name: String(l.name),
    sessions: Number(l.sessions ?? 0),
    months: ((l.months ?? []) as Record<string, unknown>[]).map((m) => ({
      month: String(m.month),
      bestKg: Number(m.best_kg),
      e1rmKg: Number(m.e1rm_kg),
    })),
  }))
  const measures = ((r.measures ?? []) as Record<string, unknown>[]).map((m) => ({
    prompt: String(m.prompt),
    first: Number(m.first),
    firstOn: String(m.first_on),
    last: Number(m.last),
    lastOn: String(m.last_on),
    answers: Number(m.answers ?? 0),
  }))
  return { workouts: { completed: Number(w.completed ?? 0), scheduled: Number(w.scheduled ?? 0) }, lifts, measures }
}

/** The last `months` calendar months, ending today: 4 on Nov 26 is Aug 1 – Nov 26. Dates are 'YYYY-MM-DD'. */
export function periodFor(today: string, months: number): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 - (months - 1), 1))
  return { from: first.toISOString().slice(0, 10), to: today }
}

/** "Aug – Nov 2026", "Nov 2026", "Nov 2026 – Feb 2027". */
export function periodLabel(from: string, to: string): string {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  if (fy === ty && fm === tm) return `${MONTH[tm - 1]} ${ty}`
  return fy === ty ? `${MONTH[fm - 1]} – ${MONTH[tm - 1]} ${ty}` : `${MONTH[fm - 1]} ${fy} – ${MONTH[tm - 1]} ${ty}`
}

/**
 * "Aug 2" for a 'YYYY-MM-DD' studio date. Not formatDay: that reads a timestamp, and a bare date
 * parsed as one is UTC midnight, the evening before in New York — it would say "Aug 1".
 */
export function dateText(date: string): string {
  const [, m, d] = date.split('-').map(Number)
  return `${MONTH[m - 1]} ${d}`
}

/** Pounds to the half: weights are loaded in 2.5 lb steps, so 142.5 must not read 143. */
export function lb(kg: number): number {
  return Math.round(kg * LB_PER_KG * 2) / 2
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`
const pct = (from: number, to: number) => (from > 0 ? `${signed(Math.round(((to - from) / from) * 100))}%` : '')

export type LiftSummary = {
  name: string
  startLb: number
  endLb: number
  /** "+65 lb (+48%)", or "Same weight" when nothing changed. */
  change: string
  up: boolean
  /** "Aug 135 → Sep 155 → Oct 185 → Nov 200". */
  climb: string
  /** "Est. max 160 → 233 lb". */
  estimated: string
}

/** Start and end are the first and last months with that lift; between them, every month trained. */
export function liftSummary(lift: ReportLift): LiftSummary | null {
  if (lift.months.length === 0) return null
  const first = lift.months[0]
  const last = lift.months[lift.months.length - 1]
  const startLb = lb(first.bestKg)
  const endLb = lb(last.bestKg)
  const d = endLb - startLb
  return {
    name: lift.name,
    startLb,
    endLb,
    change: d === 0 ? 'Same weight' : `${signed(d)} lb (${pct(startLb, endLb)})`,
    up: d > 0,
    climb: lift.months.map((m) => `${MONTH[Number(m.month.slice(5, 7)) - 1]} ${fmt(lb(m.bestKg))}`).join(' → '),
    estimated: `Est. max ${fmt(Math.round(lb(first.e1rmKg)))} → ${fmt(Math.round(lb(last.e1rmKg)))} lb`,
  }
}

/** "24 of 26 scheduled workouts (92%)", "24 workouts", or "No workouts logged yet". */
export function workoutsText(w: { completed: number; scheduled: number }): string {
  if (w.completed === 0 && w.scheduled === 0) return 'No workouts logged yet'
  if (w.scheduled === 0) return `${w.completed} workout${w.completed === 1 ? '' : 's'}`
  const rate = Math.round((Math.min(w.completed, w.scheduled) / w.scheduled) * 100)
  return `${w.completed} of ${w.scheduled} scheduled workouts (${rate}%)`
}

/** A check-in number, first against latest: "186 → 182.6 (−3.4)". One answer is just its value. */
export function measureText(m: ReportMeasure): string {
  if (m.answers <= 1 || m.firstOn === m.lastOn) return fmt(m.last)
  const d = Math.round((m.last - m.first) * 10) / 10
  return `${fmt(m.first)} → ${fmt(m.last)} (${d === 0 ? 'no change' : signed(d)})`
}

/** The client's notice: short title for a lock screen, the studio and period in the body. */
export function reportNotice(periodText: string, studio: string, forName?: string): { title: string; body: string } {
  return {
    title: forName ? `${forName}'s progress report` : 'Your progress report',
    body: `${studio}: ${periodText}. Tap to see your progress.`,
  }
}
