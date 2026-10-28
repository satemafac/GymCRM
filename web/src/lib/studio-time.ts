import { zonedTimeToUtc } from '@/lib/slots'
import { STUDIO_TIME_ZONE } from '@/lib/utils'

// The input half of what formatDateTime (lib/utils.ts) does for output.
//
// <input type="datetime-local"> hands back wall-clock time with no zone — "2026-10-20T18:00",
// meaning six in the evening AT THE STUDIO. `new Date(value)` reads that in the RUNTIME's zone:
// right on a Mac in Eastern time, and four hours early on Vercel, which runs in UTC — a 6:00 PM
// session booked by the trainer was stored as 6:00 PM UTC and shown everywhere as 2:00 PM ET,
// in the app, the client's email and their calendar feed. Local dev could never show it. Every
// server action that reads a typed time goes through here; `verify:studio-time` runs under
// TZ=UTC, the production condition, and fails if an action goes back to `new Date()`.

const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/

/**
 * A typed time as the instant it means at the studio, as ISO UTC. A value that already
 * carries its zone (`Z` or `±hh:mm`, e.g. a slot from the picker) is taken as it is. Anything
 * unreadable is null, so a caller can say so rather than store "Invalid Date".
 */
export function studioTimeToIso(value: string, timeZone: string = STUDIO_TIME_ZONE): string | null {
  const v = value.trim()
  const m = WALL_CLOCK.exec(v)
  if (m) {
    const [y, mo, d, hh, mm] = m.slice(1, 6).map(Number)
    if (hh > 23 || mm > 59) return null
    // Date.UTC rolls an impossible day over ("02-31" becomes March 3); refuse it instead.
    const day = new Date(Date.UTC(y, mo - 1, d))
    if (day.getUTCFullYear() !== y || day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d) return null
    const at = zonedTimeToUtc(y, mo, d, hh, mm, timeZone)
    return Number.isNaN(at.getTime()) ? null : at.toISOString()
  }
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(v)) {
    const at = new Date(v)
    return Number.isNaN(at.getTime()) ? null : at.toISOString()
  }
  return null
}

/**
 * "2026-09-12T17:30" + 60 -> "2026-09-12T18:30": a typed time moved on by some minutes, worked
 * out on the clock face, so the answer is still studio time and reads back the same way.
 *
 * Deliberately not `new Date(v).getTime() + ms`. The value carries no offset, so Date reads it in
 * the BROWSER's zone — the same mistake as the server's, one step earlier. The client's request
 * form did that until 2026-10-25 and posted its end time as UTC while its start was read at the
 * studio, so a phone on Pacific time asking for 6 to 7 PM asked for 6 to 10. Date.UTC carries
 * the days, months and years without touching a zone. Anything unreadable gives ''.
 */
export function addWallClockMinutes(value: string, minutes: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!m) return ''
  const [y, mo, d, h, mi] = m.slice(1, 6).map(Number)
  const out = new Date(Date.UTC(y, mo - 1, d, h, mi) + minutes * 60_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${out.getUTCFullYear()}-${pad(out.getUTCMonth() + 1)}-${pad(out.getUTCDate())}` +
    `T${pad(out.getUTCHours())}:${pad(out.getUTCMinutes())}`
  )
}

/** The other way: an instant as the studio's calendar date, "2026-10-27" — not the runtime's. */
export function studioDateOf(iso: string, timeZone: string = STUDIO_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

/**
 * An instant as a datetime-local value on the studio's clock, "2026-10-27T18:00" — what a typed
 * time's `min` needs. Only a hint for the picker: the database refuses a past start either way.
 */
export function studioWallClockOf(iso: string, timeZone: string = STUDIO_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}
