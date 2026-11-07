import { studioDateOf } from '@/lib/studio-time'
import { STUDIO_TIME_ZONE } from '@/lib/utils'

// When a check-in reminder goes out, and how it says when the check-in was due. WHICH check-ins
// are reminded, and from what hour, is decided in SQL by claim_due_check_in_reminders
// (on the due day from the studio's chosen hour, 7 PM by default, on its clock — 20261106000001,
// 20261107000004); this only words it.

/**
 * "today", "yesterday" or "3 days ago", comparing calendar dates AT THE STUDIO. The cron runs on
 * a UTC server, and a reminder at 7 PM Eastern in winter is midnight UTC: read on the server's
 * own calendar, a check-in due today said "due yesterday" — which moving reminders to the
 * evening (O20a) would have made the normal case.
 */
export function dueDayText(dueOn: string, now: Date, timeZone: string = STUDIO_TIME_ZONE): string {
  const today = studioDateOf(now.toISOString(), timeZone)
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueOn}T00:00:00Z`)) / 86_400_000)
  if (!Number.isFinite(days) || days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return `${days} days ago`
}
