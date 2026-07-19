// Server-only. Do NOT import this from a client component.
//
// Node and the browser ship different tzdata versions, so resolving this list on both
// sides of a render makes the SSR markup and the hydrated markup disagree (React caught it
// on America/Coyhaique). It lives in its own module rather than in lib/utils.ts, which
// client components import for `cn` — that put a server-only function one autocomplete
// away from reintroducing the bug.
//
// Resolve it in a server component and pass the result down as a prop.

const US_FALLBACK = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
]

export function supportedTimezones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] }
  try {
    const zones = intl.supportedValuesOf?.('timeZone')
    if (zones && zones.length > 0) return zones
  } catch {
    // Runtime without the API — fall through to the studio's own zones.
  }
  return US_FALLBACK
}
