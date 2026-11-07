// Reminder times the studio chooses (O20b) and the morning workout reminder (O20c) — the app's
// half of 20261107000004. Pure, so verify:reminder-times can hold it.
//
// The hours live on tenants.policies and are read on the studio's clock by the SQL claims; the
// defaults here must stay in step with theirs (the suite reads the migration to check).

/** When a pending check-in is reminded on its due day, unless he picks another hour. */
export const DEFAULT_CHECK_IN_REMINDER_HOUR = 19

/** A workout reminder goes out from his hour and for this long after it — never later that day. */
export const WORKOUT_REMINDER_WINDOW_HOURS = 3

export type ReminderTimes = {
  checkInHour: number
  /** Null: workout reminders are off — the default. */
  workoutHour: number | null
}

const hour = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : null
}

export function readReminderTimes(raw: unknown): ReminderTimes {
  const p = (raw ?? {}) as Record<string, unknown>
  return {
    checkInHour: hour(p.check_in_reminder_hour) ?? DEFAULT_CHECK_IN_REMINDER_HOUR,
    workoutHour: hour(p.workout_reminder_hour),
  }
}

/** "5 AM", "7 PM", "12 AM (midnight)", "12 PM (noon)". */
export function hourText(h: number): string {
  if (h === 0) return '12 AM (midnight)'
  if (h === 12) return '12 PM (noon)'
  return `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`
}

/** The words of a workout's morning reminder. Never the sets or weights — a lock screen is public. */
export function workoutReminder(workoutTitle: string, forName?: string): { title: string; body: string } {
  return forName
    ? { title: `${forName}'s workout today`, body: `${workoutTitle}. Tap to open it.` }
    : { title: 'Your workout today', body: `${workoutTitle}. Tap to start when you're ready.` }
}
