// The trainer's Nutrition tab (O18) — who is logging, and who needs a nudge. Pure, so
// verify:nutrition can hold the order and the words.
import { addDays, daysBetween } from '@/lib/program-calendar'
import { sumEntries, type DayTotals, type Totals } from '@/lib/nutrition'

/** No log for this many days (today included) and a client is slipping, not just busy. */
export const LAPSED_DAYS = 3

/** One day as `nutrition_roster` returns it (20261107000001): only days with something logged. */
export type RosterDayRow = { day: string; calories: number; protein: number; carbs: number; fat: number; entries: number }

/** The seven days ending on `today`, oldest first, the empty ones filled in — as getNutritionWeek gives them. */
export function fillWeek(rows: RosterDayRow[], today: string): DayTotals[] {
  const byDay = new Map(rows.map((r) => [r.day, r]))
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6)
    const r = byDay.get(day)
    return r
      ? {
          day,
          totals: sumEntries([{ calories: Number(r.calories), protein: Number(r.protein), carbs: Number(r.carbs), fat: Number(r.fat) }]),
          entries: Number(r.entries),
        }
      : { day, totals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, entries: 0 }
  })
}

export type LogStatus =
  | { kind: 'never' }
  /** Nothing for LAPSED_DAYS days or more. */
  | { kind: 'lapsed'; daysSince: number }
  /** Logged today, or in the last day or two — the day is not over. */
  | { kind: 'logging'; daysSince: number }

export function logStatus(lastLoggedOn: string | null, today: string): LogStatus {
  if (!lastLoggedOn) return { kind: 'never' }
  const daysSince = Math.max(0, daysBetween(lastLoggedOn, today))
  return daysSince >= LAPSED_DAYS ? { kind: 'lapsed', daysSince } : { kind: 'logging', daysSince }
}

/** "Logged today", "Last logged yesterday", "Not logged in 5 days", "Never logged". */
export function statusText(s: LogStatus): string {
  if (s.kind === 'never') return 'Never logged'
  if (s.kind === 'lapsed') return `Not logged in ${s.daysSince} days`
  if (s.daysSince === 0) return 'Logged today'
  return s.daysSince === 1 ? 'Last logged yesterday' : `Last logged ${s.daysSince} days ago`
}

export type RosterEntry = {
  clientId: string
  name: string
  goal: Totals | null
  lastLoggedOn: string | null
  week: DayTotals[]
}

const rank = (s: LogStatus) => (s.kind === 'lapsed' ? 0 : s.kind === 'never' ? 1 : 2)

/**
 * Whoever needs a nudge first: those who have stopped (the longest gap first), then those who
 * have never started, then everyone logging, fewest days logged this week first. Names break
 * ties, so the list holds still from one visit to the next.
 */
export function sortRoster<T extends RosterEntry>(rows: T[], today: string): T[] {
  const keyed = rows.map((r) => ({
    r,
    s: logStatus(r.lastLoggedOn, today),
    logged: r.week.filter((d) => d.entries > 0).length,
  }))
  keyed.sort((a, b) => {
    const byRank = rank(a.s) - rank(b.s)
    if (byRank) return byRank
    if (a.s.kind === 'lapsed' && b.s.kind === 'lapsed' && a.s.daysSince !== b.s.daysSince) return b.s.daysSince - a.s.daysSince
    if (a.logged !== b.logged) return a.logged - b.logged
    return a.r.name.localeCompare(b.r.name)
  })
  return keyed.map((k) => k.r)
}
