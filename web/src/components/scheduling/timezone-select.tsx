'use client'

import { useMemo } from 'react'

// The studio's own zones first — this is a Maryland/NoVA business, so Eastern should be
// one tap away rather than buried in 400 IANA names (Jakob's Law: match the shape of the
// choice people actually make). The full list stays available underneath.
const COMMON = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
]

// Intl.supportedValuesOf is widely available but not in older TS lib definitions.
function allZones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (k: string) => string[] }
  try {
    return intl.supportedValuesOf?.('timeZone') ?? []
  } catch {
    return []
  }
}

const label = (tz: string) => tz.replace(/_/g, ' ').replace('/', ' — ')

export function TimezoneSelect({
  name = 'timezone',
  id = 'loc-tz',
  defaultValue,
  className,
}: {
  name?: string
  id?: string
  defaultValue?: string
  className?: string
}) {
  const zones = useMemo(() => {
    const all = allZones()
    const rest = all.filter((z) => !COMMON.includes(z))
    // Group the long tail by region so scrolling has landmarks.
    const byRegion = new Map<string, string[]>()
    for (const z of rest) {
      const region = z.includes('/') ? z.split('/')[0] : 'Other'
      const arr = byRegion.get(region)
      if (arr) arr.push(z)
      else byRegion.set(region, [z])
    }
    return [...byRegion.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [])

  // Fall back to the viewer's own zone, then Eastern, so the field is never empty.
  const initial =
    defaultValue ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '') ||
    'America/New_York'

  return (
    <select id={id} name={name} defaultValue={initial} className={className} required>
      <optgroup label="Common">
        {COMMON.map((z) => (
          <option key={z} value={z}>
            {label(z)}
          </option>
        ))}
      </optgroup>
      {zones.map(([region, list]) => (
        <optgroup key={region} label={region}>
          {list.map((z) => (
            <option key={z} value={z}>
              {label(z)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
