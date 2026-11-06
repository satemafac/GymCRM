import { studioTimeToIso } from '@/lib/studio-time'
import { STUDIO_TIME_ZONE } from '@/lib/utils'

// The trainer's calendar (O19): where every session and block of time off sits in a week —
// pure, so verify:calendar can hold it under TZ=UTC.
//
// Everything is placed on the STUDIO's clock and calendar and worked out here, on the server:
// the browser only draws minutes it is handed. Production runs in UTC, and a 7 PM session read
// on the server's own clock is midnight, in tomorrow's column.

export type CalendarStatus = 'requested' | 'confirmed' | 'completed' | 'no_show'

export type CalendarItem =
  | {
      kind: 'session'
      id: string
      startsAt: string
      endsAt: string
      status: CalendarStatus
      clientId: string
      clientName: string
      locationName: string | null
      weekly: boolean
    }
  | { kind: 'timeoff'; id: string; startsAt: string; endsAt: string; reason: string | null }

/** An item placed in one day's column: minutes since the studio's midnight, and its lane. */
export type Placed = CalendarItem & {
  day: string
  startMin: number
  endMin: number
  /** Overlapping items sit side by side: this one's lane, and how many lanes its group needs. */
  lane: number
  lanes: number
  timeText: string
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "2026-11-09" moved by whole days, on the calendar (no clock, so no zone to get wrong). */
export function addDays(day: string, n: number): string {
  const d = new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** The Monday of the week a day falls in. */
export function weekStartOf(day: string): string {
  const weekday = new Date(Date.parse(`${day}T00:00:00Z`)).getUTCDay() // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7))
}

export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** The instants a week covers: Monday 00:00 to the next Monday 00:00, at the studio. */
export function weekRange(monday: string, timeZone: string = STUDIO_TIME_ZONE): { fromIso: string; toIso: string } {
  return {
    fromIso: studioTimeToIso(`${monday}T00:00`, timeZone)!,
    toIso: studioTimeToIso(`${addDays(monday, 7)}T00:00`, timeZone)!,
  }
}

/** An instant as the studio's calendar day and minutes since its midnight. */
export function studioParts(iso: string, timeZone: string = STUDIO_TIME_ZONE): { day: string; minutes: number } {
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
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) }
}

/** "6:00 PM" from minutes since midnight — no Date, so no runtime zone. */
export function clockText(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440
  const h = Math.floor(m / 60)
  return `${((h + 11) % 12) + 1}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`
}

/** "Mon 9" for a column head, "Monday, November 9" for a heading. */
export function dayText(day: string, long = false): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    ...(long ? { weekday: 'long', month: 'long', day: 'numeric' } : { weekday: 'short', day: 'numeric' }),
  }).format(new Date(`${day}T00:00:00Z`))
}

/** "Nov 9 – 15, 2026", or "Oct 26 – Nov 1, 2026" across a month. */
export function weekText(monday: string): string {
  const sunday = addDays(monday, 6)
  const f = (day: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...opts }).format(new Date(`${day}T00:00:00Z`))
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7)
  return `${f(monday, { month: 'short', day: 'numeric' })} – ${f(sunday, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}, ${sunday.slice(0, 4)}`
}

/**
 * Lanes for one day: items that overlap share the width side by side, the way any calendar does.
 * Sorted by start (longest first on a tie); each joins the first lane that is free by then, and
 * every item in an overlapping group learns how many lanes the group needed.
 */
export function assignLanes<T extends { startMin: number; endMin: number }>(items: T[]): (T & { lane: number; lanes: number })[] {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin)
  const out: (T & { lane: number; lanes: number })[] = []
  let group: (T & { lane: number; lanes: number })[] = []
  let laneEnds: number[] = []
  let groupEnd = -1
  const close = () => {
    for (const g of group) g.lanes = laneEnds.length
    group = []
    laneEnds = []
  }
  for (const it of sorted) {
    if (it.startMin >= groupEnd) {
      close()
      groupEnd = -1
    }
    let lane = laneEnds.findIndex((end) => end <= it.startMin)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(it.endMin)
    } else laneEnds[lane] = it.endMin
    const placed = { ...it, lane, lanes: 1 }
    group.push(placed)
    out.push(placed)
    groupEnd = Math.max(groupEnd, it.endMin)
  }
  close()
  return out
}

/**
 * Each item into its day's column within the week, clipped to that day (a session past midnight
 * is drawn to the end of its own day), with its lane and its "6:00 – 7:00 PM".
 */
export function placeWeek(items: CalendarItem[], days: string[], timeZone: string = STUDIO_TIME_ZONE): Record<string, Placed[]> {
  const byDay: Record<string, (CalendarItem & { day: string; startMin: number; endMin: number; timeText: string })[]> =
    Object.fromEntries(days.map((d) => [d, []]))
  for (const item of items) {
    const start = studioParts(item.startsAt, timeZone)
    const end = studioParts(item.endsAt, timeZone)
    if (!(start.day in byDay)) continue
    const endMin = end.day === start.day ? end.minutes : 24 * 60
    if (endMin <= start.minutes) continue
    byDay[start.day].push({
      ...item,
      day: start.day,
      startMin: start.minutes,
      endMin,
      timeText: `${clockText(start.minutes)} – ${clockText(end.minutes)}`,
    })
  }
  return Object.fromEntries(days.map((d) => [d, assignLanes(byDay[d]) as Placed[]]))
}

/**
 * The hours the grid shows: 6 AM to 9 PM, stretched to take in anything earlier or later, so a
 * 5 AM session is on the grid rather than above it.
 */
export function hourBounds(placed: Record<string, Placed[]>, defaults = { start: 6, end: 21 }): { startHour: number; endHour: number } {
  let startHour = defaults.start
  let endHour = defaults.end
  for (const list of Object.values(placed)) {
    for (const p of list) {
      startHour = Math.min(startHour, Math.floor(p.startMin / 60))
      endHour = Math.max(endHour, Math.ceil(p.endMin / 60))
    }
  }
  return { startHour: Math.max(0, startHour), endHour: Math.min(24, endHour) }
}

/** The 30-minute slot a click lands in, as a datetime-local value on the studio's clock. */
export function slotAt(day: string, minutes: number): string {
  const m = Math.max(0, Math.min(24 * 60 - 30, Math.floor(minutes / 30) * 30))
  return `${day}T${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}
