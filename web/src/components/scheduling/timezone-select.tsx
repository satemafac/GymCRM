'use client'

import { useMemo } from 'react'
import { Select } from '@/components/ui/form'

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

const label = (tz: string) => tz.replace(/_/g, ' ').replace('/', ' — ')

export function TimezoneSelect({
  zones,
  name = 'timezone',
  id = 'loc-tz',
  defaultValue = 'America/New_York',
  className,
}: {
  /**
   * The full IANA list, resolved ONCE on the server and passed in.
   *
   * Do not call Intl.supportedValuesOf() here. Node and the browser ship different tzdata
   * versions, so the two renders disagree on entries like America/Coyhaique and React
   * throws a hydration mismatch. Same reason there is no
   * Intl.DateTimeFormat().resolvedOptions() fallback for the default: that is UTC on the
   * server and the viewer's zone in the browser.
   */
  zones: string[]
  name?: string
  id?: string
  defaultValue?: string
  className?: string
}) {
  const grouped = useMemo(() => {
    const byRegion = new Map<string, string[]>()
    for (const z of zones) {
      if (COMMON.includes(z)) continue
      const region = z.includes('/') ? z.split('/')[0] : 'Other'
      const arr = byRegion.get(region)
      if (arr) arr.push(z)
      else byRegion.set(region, [z])
    }
    return [...byRegion.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [zones])

  return (
    <Select id={id} name={name} defaultValue={defaultValue} className={className} required>
      <optgroup label="Common">
        {COMMON.map((z) => (
          <option key={z} value={z}>
            {label(z)}
          </option>
        ))}
      </optgroup>
      {grouped.map(([region, list]) => (
        <optgroup key={region} label={region}>
          {list.map((z) => (
            <option key={z} value={z}>
              {label(z)}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  )
}
