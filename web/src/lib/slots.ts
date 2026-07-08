// Availability slot generation. Turns weekly availability_rules into concrete
// bookable slots (UTC instants), minus one-off blocks and already-taken bookings.
// Times in availability_rules are wall-clock in the location's IANA timezone.

export type SlotRule = {
  location_id: string | null
  weekday: number // 0=Sun..6=Sat
  start_time: string // 'HH:MM[:SS]'
  end_time: string
  slot_minutes: number
}

export type SlotBlock = { location_id: string | null; starts_at: string; ends_at: string }
export type SlotBooking = { starts_at: string; ends_at: string }
export type SlotLocation = { id: string | null; name: string | null; timezone: string }

export type Slot = {
  startsAt: string // ISO UTC
  endsAt: string
  locationId: string | null
  locationName: string | null
  timezone: string
}

// Offset (localWallClock - UTC) in ms for a given UTC instant in a timezone.
function tzOffsetMs(utcMs: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const map: Record<string, number> = {}
  for (const p of dtf.formatToParts(new Date(utcMs))) {
    if (p.type !== 'literal') map[p.type] = Number(p.value)
  }
  // Intl gives hour 24 for midnight in some engines; normalize.
  const hour = map.hour === 24 ? 0 : map.hour
  const asUTC = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second)
  return asUTC - utcMs
}

// Convert a wall-clock time in `timeZone` to the UTC instant (DST-safe, two-pass).
export function zonedTimeToUtc(
  y: number,
  mo: number,
  d: number,
  hh: number,
  mm: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(y, mo - 1, d, hh, mm)
  let offset = tzOffsetMs(guess, timeZone)
  offset = tzOffsetMs(guess - offset, timeZone)
  return new Date(guess - offset)
}

function parseHm(t: string): { hh: number; mm: number } {
  const [hh, mm] = t.split(':')
  return { hh: Number(hh), mm: Number(mm) }
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

export function generateSlots(params: {
  locations: SlotLocation[]
  rules: SlotRule[]
  blocks: SlotBlock[]
  bookings: SlotBooking[]
  nowMs: number
  days: number
  max?: number
}): Slot[] {
  const { locations, rules, blocks, bookings, nowMs, days, max = 60 } = params
  const slots: Slot[] = []
  const seen = new Set<string>()

  const bookingRanges = bookings.map((b) => [
    new Date(b.starts_at).getTime(),
    new Date(b.ends_at).getTime(),
  ])

  for (const loc of locations) {
    const tz = loc.timezone || 'America/New_York'
    const locBlocks = blocks
      .filter((bl) => bl.location_id === null || bl.location_id === loc.id)
      .map((bl) => [new Date(bl.starts_at).getTime(), new Date(bl.ends_at).getTime()])

    for (let i = 0; i < days; i++) {
      // Calendar date `i` days out, read in the location timezone.
      const dayInstant = nowMs + i * 86_400_000
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date(dayInstant))
      const pm: Record<string, number> = {}
      for (const p of parts) if (p.type !== 'literal') pm[p.type] = Number(p.value)
      const weekday = new Date(Date.UTC(pm.year, pm.month - 1, pm.day)).getUTCDay()

      const dayRules = rules.filter(
        (r) => (r.location_id === null || r.location_id === loc.id) && r.weekday === weekday,
      )

      for (const rule of dayRules) {
        const start = parseHm(rule.start_time)
        const end = parseHm(rule.end_time)
        const endMinutes = end.hh * 60 + end.mm
        const step = rule.slot_minutes
        for (
          let m = start.hh * 60 + start.mm;
          m + step <= endMinutes;
          m += step
        ) {
          const startUtc = zonedTimeToUtc(pm.year, pm.month, pm.day, Math.floor(m / 60), m % 60, tz)
          const s = startUtc.getTime()
          const e = s + step * 60_000
          if (s <= nowMs) continue
          if (locBlocks.some(([bs, be]) => overlaps(s, e, bs, be))) continue
          if (bookingRanges.some(([bs, be]) => overlaps(s, e, bs, be))) continue
          const key = `${loc.id}|${s}`
          if (seen.has(key)) continue
          seen.add(key)
          slots.push({
            startsAt: new Date(s).toISOString(),
            endsAt: new Date(e).toISOString(),
            locationId: loc.id,
            locationName: loc.name,
            timezone: tz,
          })
        }
      }
    }
  }

  slots.sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
  return slots.slice(0, max)
}
