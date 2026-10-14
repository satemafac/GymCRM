// A client's workouts as a calendar, not a pile (O4). Pure, so `verify:program-calendar` holds it.
//
// Until programs, a client had a handful of workouts and one list, newest date first, did the
// job. A 12-week program puts 48 dated workouts in that list at once — newest first means week 12
// on top and this week buried. So the list is grouped by when: what is today, the next two weeks,
// everything after that folded away, anything without a date, and the last month for reference.

import { addDays, daysBetween } from '@/lib/program-calendar'

export const COMING_UP_DAYS = 14
export const EARLIER_DAYS = 30

export type CalendarItem = {
  id: string
  title: string
  scheduledOn: string | null
  status: string
  itemCount: number
  createdAt: string
  /** Set when the workout came from a program: which one, and which week of it. */
  program: { title: string; week: number } | null
}

export type CalendarGroups = {
  today: CalendarItem[]
  comingUp: CalendarItem[]
  later: CalendarItem[]
  undated: CalendarItem[]
  earlier: CalendarItem[]
}

/**
 * `today` is the studio's date (YYYY-MM-DD). Coming up is the next 13 days; later is from day
 * 14 on. Earlier keeps the last 30 days, most recent first; anything older is not shown.
 */
export function groupCalendar(items: CalendarItem[], today: string): CalendarGroups {
  const horizon = addDays(today, COMING_UP_DAYS)
  const since = addDays(today, -EARLIER_DAYS)
  const groups: CalendarGroups = { today: [], comingUp: [], later: [], undated: [], earlier: [] }

  for (const item of items) {
    const d = item.scheduledOn
    if (!d) groups.undated.push(item)
    else if (d === today) groups.today.push(item)
    else if (d > today && d < horizon) groups.comingUp.push(item)
    else if (d >= horizon) groups.later.push(item)
    else if (d >= since) groups.earlier.push(item)
  }

  const soonest = (a: CalendarItem, b: CalendarItem) =>
    (a.scheduledOn ?? '').localeCompare(b.scheduledOn ?? '') || a.title.localeCompare(b.title)
  groups.today.sort(soonest)
  groups.comingUp.sort(soonest)
  groups.later.sort(soonest)
  groups.undated.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  groups.earlier.sort((a, b) => -soonest(a, b))
  return groups
}

/** Which week of its program a dated workout falls in, from the day the client started. */
export function weekOfProgram(startOn: string, scheduledOn: string): number {
  return Math.floor(daysBetween(startOn, scheduledOn) / 7) + 1
}
