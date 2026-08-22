import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// A link we are willing to put in an href.
//
// `javascript:` in an href executes on click, so an exercise's demo-video URL — authored by a
// trainer, rendered to their CLIENTS — is a stored-XSS sink. The trainer is trusted with their
// own tenant's data, but not with running script in a client's session, which is what this
// would let a compromised or malicious staff account do. `type="url"` on the input is
// client-side only and does not restrict the scheme, so this is checked on write AND on
// render: the write boundary stops new ones, the render guard neutralises anything already
// stored.
export function isSafeExternalUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url)
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

// URL-safe slug for tenant subdomains / booking links.
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

// The studio's timezone. Every scheduling surface in the app already assumes Eastern
// (check-in-data, slots, scheduling-data, validators all default to it); this is the shared
// client-safe constant for that assumption. Revisit when tenants span timezones.
export const STUDIO_TIME_ZONE = 'America/New_York'

// Human-friendly datetime, e.g. "Fri, Jul 10, 9:00 AM". Defaults to the studio timezone —
// NOT the runtime's. Without a pinned zone, a server component renders the time in Vercel's
// UTC while the browser renders it in the viewer's local zone: the wall-clock time is wrong
// on the server (a 6:30 PM ET session showed as 10:30 PM), and in a client component the two
// renders disagree and React throws a hydration mismatch (#418). Pass an explicit zone (e.g.
// a location's) to override.
export function formatDateTime(iso: string, timeZone: string = STUDIO_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso))
}

// Date only, e.g. "Nov 19". Same pinned-zone reasoning as formatDateTime: an expiry
// rendered in Vercel's UTC can read as the wrong day either side of midnight.
export function formatDay(iso: string, timeZone: string = STUDIO_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone }).format(
    new Date(iso),
  )
}

/** Whole days from now until `iso`, rounded up. Negative once it's past. */
export function daysUntil(iso: string, nowMs: number = Date.now()): number {
  return Math.ceil((new Date(iso).getTime() - nowMs) / 86400_000)
}

// A yyyy-mm-dd date turned into the LAST instant of that day in the studio zone.
//
// "Expires Nov 19" has to mean the client still has all of the 19th. Parsing the bare date
// gives midnight UTC, which in America/New_York is 7pm on the 18th — the sweep would take
// their sessions a day early, and in the client's own timezone it would look like a bug.
// Derive the zone's offset for that specific date so DST is handled rather than assumed.
export function endOfDayIso(ymd: string, timeZone: string = STUDIO_TIME_ZONE): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const utcGuess = Date.UTC(y, m - 1, d, 23, 59, 59, 999)
  // What wall-clock time does the zone show for that UTC instant? The gap is its offset.
  const asZoned = new Date(
    new Date(utcGuess).toLocaleString('en-US', { timeZone }),
  ).getTime()
  const asUtc = new Date(new Date(utcGuess).toLocaleString('en-US', { timeZone: 'UTC' })).getTime()
  return new Date(utcGuess + (asUtc - asZoned)).toISOString()
}

// Cents → currency string, e.g. 12000 → "$120.00".
export function formatMoney(cents: number, currency = 'usd'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100)
}

// NOTE: supportedTimezones() deliberately does NOT live here — see lib/timezones.ts.
// This module is imported by client components for `cn`, and a server-only function
// sitting alongside it is how the tzdata hydration mismatch got written in the first place.
