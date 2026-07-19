'use client'

import { useActionState } from 'react'
import { createLocation, deleteLocation, type ActionState } from '@/app/actions/scheduling'
import { Input, Label, MiniSubmit, selectClass } from '@/components/ui/form'
import { RowAction } from './row-action'
import { TimezoneSelect } from './timezone-select'
import type { LocationRow } from '@/lib/scheduling-data'

export function LocationManager({
  locations,
  timezones,
  ruleCounts = {},
}: {
  locations: LocationRow[]
  /** Resolved on the server — see TimezoneSelect for why it cannot be computed here. */
  timezones: string[]
  /** Availability windows per location id — deleting a location cascades to them. */
  ruleCounts?: Record<string, number>
}) {
  const [state, action] = useActionState<ActionState, FormData>(createLocation, undefined)
  return (
    <div className="space-y-4">
      {locations.length > 0 && (
        <ul className="space-y-2">
          {locations.map((l) => (
            <li
              key={l.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-2"
            >
              <div>
                <span className="text-sm text-fg">{l.name}</span>
                <span className="ml-2 text-xs text-muted">
                  {l.timezone}
                  {l.address ? ` · ${l.address}` : ''}
                  {!l.is_active ? ' · inactive' : ''}
                  {ruleCounts[l.id] ? ` · ${ruleCounts[l.id]} availability window${ruleCounts[l.id] === 1 ? '' : 's'}` : ''}
                </span>
              </div>
              <RowAction
                action={deleteLocation}
                id={l.id}
                label="Remove"
                tone="danger"
                // Removing a location cascades to its availability windows. Say so with
                // the real number rather than letting a week's schedule vanish silently.
                confirm={{
                  title: `Remove ${l.name}?`,
                  message: ruleCounts[l.id]
                    ? `Its ${ruleCounts[l.id]} availability window${ruleCounts[l.id] === 1 ? '' : 's'} will be deleted too. This cannot be undone.`
                    : 'This cannot be undone.',
                  confirmLabel: 'Remove location',
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <form action={action} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="loc-name">Location name</Label>
          <Input id="loc-name" name="name" placeholder="Frederick studio" required />
        </div>
        <div>
          <Label htmlFor="loc-tz">Timezone</Label>
          <TimezoneSelect zones={timezones} className={selectClass} />
        </div>
        <div>
          <Label htmlFor="loc-addr">Address (optional)</Label>
          <Input id="loc-addr" name="address" />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2">
          <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
            Add location
          </MiniSubmit>
          {state?.error && <span className="text-sm text-danger">{state.error}</span>}
          {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
        </div>
      </form>
    </div>
  )
}
