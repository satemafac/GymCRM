import { createHmac, timingSafeEqual } from 'crypto'

// Stateless, signed feed token so a calendar app can subscribe without a session.
// token = base64url(userId).base64url(HMAC-SHA256(userId)). No DB column needed.
function secret(): string {
  return process.env.ICAL_SECRET ?? process.env.CRON_SECRET ?? ''
}

export function signFeedToken(userId: string): string | null {
  const s = secret()
  if (!s) return null
  const sig = createHmac('sha256', s).update(userId).digest('base64url')
  return `${Buffer.from(userId).toString('base64url')}.${sig}`
}

export function verifyFeedToken(token: string): string | null {
  const s = secret()
  if (!s) return null
  const [uidPart, sig] = token.split('.')
  if (!uidPart || !sig) return null
  let userId: string
  try {
    userId = Buffer.from(uidPart, 'base64url').toString('utf8')
  } catch {
    return null
  }
  const expected = createHmac('sha256', s).update(userId).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return null
  return timingSafeEqual(a, b) ? userId : null
}

export type ICSEvent = {
  uid: string
  start: string // ISO
  end: string
  summary: string
  location?: string | null
  description?: string | null
}

// ISO → iCal UTC stamp: 2026-07-20T13:00:00.000Z → 20260720T130000Z
function icsDate(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

function esc(s: string): string {
  return s.replace(/([,;\\])/g, '\\$1').replace(/\r?\n/g, '\\n')
}

export function buildICS(calName: string, events: ICSEvent[], stampIso: string): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Untapped Potential//Scheduling//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(calName)}`,
  ]
  const stamp = icsDate(stampIso)
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsDate(e.start)}`,
      `DTEND:${icsDate(e.end)}`,
      `SUMMARY:${esc(e.summary)}`,
    )
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`)
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}
