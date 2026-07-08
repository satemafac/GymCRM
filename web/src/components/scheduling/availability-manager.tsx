'use client'

import { useActionState } from 'react'
import {
  createAvailabilityRule,
  deleteAvailabilityRule,
  type ActionState,
} from '@/app/actions/scheduling'
import { Input, Label, MiniSubmit } from '@/components/ui/form'
import { RowAction } from './row-action'
import type { AvailabilityRuleRow, LocationRow } from '@/lib/scheduling-data'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const selectCls =
  'w-full rounded-lg border border-border bg-elevated px-3 py-2 text-fg outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand'

export function AvailabilityManager({
  rules,
  locations,
}: {
  rules: AvailabilityRuleRow[]
  locations: LocationRow[]
}) {
  const [state, action] = useActionState<ActionState, FormData>(createAvailabilityRule, undefined)
  return (
    <div className="space-y-4">
      {rules.length > 0 && (
        <ul className="space-y-2">
          {rules.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-2"
            >
              <span className="text-sm text-fg">
                {WEEKDAYS[r.weekday]} · {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)} ·{' '}
                {r.slot_minutes}m{r.locationName ? ` · ${r.locationName}` : ''}
              </span>
              <RowAction action={deleteAvailabilityRule} id={r.id} label="Remove" tone="danger" />
            </li>
          ))}
        </ul>
      )}
      <form action={action} className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="av-weekday">Day</Label>
          <select id="av-weekday" name="weekday" defaultValue="1" className={selectCls}>
            {WEEKDAYS.map((d, i) => (
              <option key={i} value={i}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="av-loc">Location</Label>
          <select id="av-loc" name="locationId" defaultValue="" className={selectCls}>
            <option value="">Any location</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="av-start">Start</Label>
          <Input id="av-start" name="startTime" type="time" required />
        </div>
        <div>
          <Label htmlFor="av-end">End</Label>
          <Input id="av-end" name="endTime" type="time" required />
        </div>
        <div>
          <Label htmlFor="av-slot">Slot length (min)</Label>
          <Input id="av-slot" name="slotMinutes" type="number" min="5" step="5" defaultValue="60" />
        </div>
        <div className="flex items-end gap-3">
          <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
            Add availability
          </MiniSubmit>
        </div>
        {(state?.error || state?.ok) && (
          <div className="sm:col-span-2">
            {state?.error && <span className="text-sm text-danger">{state.error}</span>}
            {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
          </div>
        )}
      </form>
    </div>
  )
}
