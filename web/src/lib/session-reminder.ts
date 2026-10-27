import { studioDateOf } from '@/lib/studio-time'
import { formatDateTime, STUDIO_TIME_ZONE } from '@/lib/utils'

// The words of a session reminder (20261026000001). WHICH sessions get one, and when, is decided
// in SQL by claim_due_session_reminders and nowhere else; this file only says what the message
// reads. A reminder goes out before the studio's free-cancellation window closes, so it says until
// when cancelling keeps the credit — the claim hands over that moment as `free_until`.
//
// Everything here is pure and rendered in the studio's zone, never the runtime's: production
// runs in UTC, and a 7 PM session read there is "midnight tomorrow". `verify:reminders` runs it
// under TZ=UTC for that reason.
//
// What a reminder carries: when, where, and how to cancel. Never the client's or trainer's note,
// weights or injuries — it lands on a lock screen and in an inbox preview.

/**
 * "today", "tomorrow", or the weekday ("on Thursday"), comparing calendar dates AT THE STUDIO.
 * Normally "tomorrow"; a run catching up after a missed one can reach a session later today.
 */
export function reminderDay(startsAt: string, now: Date, timeZone: string = STUDIO_TIME_ZONE): string {
  const day = studioDateOf(startsAt, timeZone)
  const today = studioDateOf(now.toISOString(), timeZone)
  if (day === today) return 'today'
  const diff = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  if (diff === 1) return 'tomorrow'
  return `on ${new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone }).format(new Date(startsAt))}`
}

/** With no window to beat: cancelling is free up to the session itself. */
export const CANCEL_HINT = "Can't make it? Cancel in the app."

/** "6:00 PM today", "6:00 PM tomorrow", "6:00 PM on Thursday" — studio time, studio calendar. */
export function freeUntilText(freeUntil: string, now: Date, timeZone: string = STUDIO_TIME_ZONE): string {
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(freeUntil))
  return `${time} ${reminderDay(freeUntil, now, timeZone)}`
}

/** The line that says how to cancel, and by when, so a client who cannot come keeps the credit. */
export function cancelLine(startsAt: string, freeUntil: string | null | undefined, now: Date, timeZone: string = STUDIO_TIME_ZONE): string {
  if (!freeUntil || Date.parse(freeUntil) >= Date.parse(startsAt)) return CANCEL_HINT
  return `Can't make it? Cancel by ${freeUntilText(freeUntil, now, timeZone)} to keep your credit.`
}

export type SessionReminder = {
  /** Push/bell title and email subject. */
  title: string
  /** Push/bell body: when, where, how to cancel. */
  body: string
  /** "Tue, Oct 27, 6:00 PM ET" */
  whenText: string
  /** "tomorrow" / "today" / "on Thursday" */
  dayText: string
  /** "6:00 PM today" — the end of free cancellation, or null when there is no window. */
  freeUntilText: string | null
}

export function sessionReminder(opts: {
  startsAt: string
  now: Date
  /** The booking's location, when it has one. */
  locationName?: string | null
  /** A family member's name: the guardian is reminded about THEIR session. */
  forName?: string
  /** When free cancellation ends (`starts_at - window`, from the claim). */
  freeUntil?: string | null
  timeZone?: string
}): SessionReminder {
  const tz = opts.timeZone ?? STUDIO_TIME_ZONE
  const whenText = formatDateTime(opts.startsAt, tz) + ' ET'
  const dayText = reminderDay(opts.startsAt, opts.now, tz)
  const where = opts.locationName?.trim() ? ` · ${opts.locationName.trim()}` : ''
  return {
    title: opts.forName ? `${opts.forName}'s session is ${dayText}` : `Your session is ${dayText}`,
    body: `${whenText}${where}. ${cancelLine(opts.startsAt, opts.freeUntil, opts.now, tz)}`,
    whenText,
    dayText,
    freeUntilText:
      opts.freeUntil && Date.parse(opts.freeUntil) < Date.parse(opts.startsAt) ? freeUntilText(opts.freeUntil, opts.now, tz) : null,
  }
}
