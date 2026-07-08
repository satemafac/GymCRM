'use client'

import { useActionState } from 'react'
import { createLocation, deleteLocation, type ActionState } from '@/app/actions/scheduling'
import { Input, Label, MiniSubmit } from '@/components/ui/form'
import { RowAction } from './row-action'
import type { LocationRow } from '@/lib/scheduling-data'

export function LocationManager({ locations }: { locations: LocationRow[] }) {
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
                </span>
              </div>
              <RowAction action={deleteLocation} id={l.id} label="Remove" tone="danger" />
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
          <Input id="loc-tz" name="timezone" defaultValue="America/New_York" />
        </div>
        <div>
          <Label htmlFor="loc-addr">Address (optional)</Label>
          <Input id="loc-addr" name="address" />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2">
          <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
            Add location
          </MiniSubmit>
          {state?.error && <span className="text-sm text-danger">{state.error}</span>}
          {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
        </div>
      </form>
    </div>
  )
}
