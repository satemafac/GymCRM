import { addDays, weekdayName, formatProgramDate } from '@/lib/program-calendar'

// Weekly sessions (O5) — the parts both the form and the client page need, kept pure.
//
// The database books a series (create_booking_series, 20261014000002); this only says what it
// WILL book, before the trainer presses the button. The two must agree week for week —
// `verify:booking-series` runs the same cases through both — except that only the database
// can see a clash, so the preview shows the weeks it will try and the result says which it
// skipped.

export const SERIES_ENDS = ['credits', 'count', 'date'] as const
export type SeriesEnd = (typeof SERIES_ENDS)[number]

/** Why a series stopped where it did. 'year' is the cap: 52 weeks ahead at most. */
export type SeriesStop = SeriesEnd | 'year'

export const SERIES_MAX_WEEKS = 52

/**
 * The dates a weekly series starting on `firstOn` would book, ignoring clashes. Every kind
 * also stops when `credits` run out — a booking takes its credit when it is made.
 */
export function weeklyDates(opts: {
  firstOn: string
  ends: SeriesEnd
  count?: number | null
  untilOn?: string | null
  credits: number
}): { dates: string[]; stoppedBy: SeriesStop } {
  const dates: string[] = []
  let credits = opts.credits
  for (let week = 0; ; week++) {
    if (opts.ends === 'count' && dates.length >= (opts.count ?? 0)) return { dates, stoppedBy: 'count' }
    const day = addDays(opts.firstOn, 7 * week)
    if (opts.ends === 'date' && (!opts.untilOn || day > opts.untilOn)) return { dates, stoppedBy: 'date' }
    if (credits <= 0) return { dates, stoppedBy: 'credits' }
    if (week >= SERIES_MAX_WEEKS) return { dates, stoppedBy: 'year' }
    dates.push(day)
    credits--
  }
}

/** "18:00" or "18:00:00" → "6:00 PM". A wall-clock time; no zone involved. */
export function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  const hour = h % 12 === 0 ? 12 : h % 12
  return `${hour}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** "Tuesdays at 6:00 PM" — the slot, as a person would say it. */
export function describeSlot(firstOn: string, startsTime: string): string {
  return `${weekdayName(firstOn)}s at ${formatClock(startsTime)}`
}

/** "Tue, Oct 27 – Tue, Nov 10", or a single date. */
export function describeSpan(dates: string[]): string {
  if (dates.length === 0) return ''
  const first = formatProgramDate(dates[0])
  return dates.length === 1 ? first : `${first} – ${formatProgramDate(dates[dates.length - 1])}`
}

/**
 * Why a series stopped short of what was asked, in a sentence for the trainer — or null when
 * it simply did what it was asked. Running out of credits is only news when he asked for a
 * number or a date; "until their credits run out" doing exactly that is not.
 */
export function stopNote(ends: SeriesEnd, stoppedBy: SeriesStop, booked: number, asked?: number | null): string | null {
  if (stoppedBy === 'year') return 'A series books a year ahead at most.'
  if (stoppedBy === 'credits' && ends !== 'credits') {
    return ends === 'count' && asked
      ? `Stopped at ${booked} of ${asked}: that was all their credits.`
      : 'Stopped before the end date: that was all their credits.'
  }
  return null
}
