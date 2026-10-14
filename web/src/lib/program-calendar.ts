// Calendar programs (O4) — the date arithmetic and the grid, kept pure so `verify:program-calendar`
// can hold them without a database.
//
// A program is weeks × days. Day 1 is the client's first day, whatever weekday that is — it is
// how HubFit's grid and Terrence himself count ("day 1, 2, 4, 5 of each week"). Dates are
// calendar dates (YYYY-MM-DD), so every step here is done in UTC, where no timezone can move a
// date to the day before.

export const DAYS_PER_WEEK = 7
export const MAX_WEEKS = 52

function toUtc(ymd: string): Date {
  return new Date(`${ymd}T00:00:00Z`)
}

/** `ymd` plus `days` (which may be negative). */
export function addDays(ymd: string, days: number): string {
  const d = toUtc(ymd)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Whole days from `from` to `to`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000)
}

/**
 * The date day `day` of week `week` falls on, for a client who started on `startOn`.
 * Must match `assign_program` in SQL: start + (week - 1) * 7 + (day - 1).
 */
export function programDate(startOn: string, week: number, day: number): string {
  return addDays(startOn, (week - 1) * DAYS_PER_WEEK + (day - 1))
}

export type ProgramProgress =
  | { state: 'upcoming'; startsIn: number }
  | { state: 'running'; week: number }
  | { state: 'finished' }

/** Where a client is in a program on `today`: not started yet, in week N, or past the end. */
export function programProgress(startOn: string, today: string, weeks: number): ProgramProgress {
  const elapsed = daysBetween(startOn, today)
  if (elapsed < 0) return { state: 'upcoming', startsIn: -elapsed }
  const week = Math.floor(elapsed / DAYS_PER_WEEK) + 1
  return week > weeks ? { state: 'finished' } : { state: 'running', week }
}

/** The weekday a date falls on, short — "Mon". */
export function weekdayOf(ymd: string): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(toUtc(ymd))
}

/** The weekday in full — "Wednesday". */
export function weekdayName(ymd: string): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(toUtc(ymd))
}

/** "Mon, Oct 13" for a calendar date. */
export function formatProgramDate(ymd: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(toUtc(ymd))
}

/** The next Monday on or after `today` — when most programs start. */
export function nextMonday(today: string): string {
  const weekday = toUtc(today).getUTCDay() // 0 = Sunday
  return addDays(today, (8 - weekday) % 7)
}

/**
 * The schedule as the builder draws it: every week 1..weeks, each with all seven days, each with
 * its workouts in order. Empty weeks and rest days are present, not skipped — a rest day is part
 * of the plan.
 */
export function scheduleGrid<T extends { week: number; day: number; position: number }>(
  rows: T[],
  weeks: number,
): { week: number; days: { day: number; workouts: T[] }[] }[] {
  const sorted = [...rows].sort((a, b) => a.week - b.week || a.day - b.day || a.position - b.position)
  return Array.from({ length: weeks }, (_, i) => {
    const week = i + 1
    return {
      week,
      days: Array.from({ length: DAYS_PER_WEEK }, (_, j) => ({
        day: j + 1,
        workouts: sorted.filter((r) => r.week === week && r.day === j + 1),
      })),
    }
  })
}
