'use client'

import { useActionState, useState } from 'react'
import { assignClientLocation, type ActionState } from '@/app/actions/scheduling'
import { MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn } from '@/lib/utils'

export function AssignLocationForm({
  clientId,
  currentLocationId,
  locations,
}: {
  clientId: string
  currentLocationId: string | null
  locations: { id: string; name: string }[]
}) {
  const [state, action] = useActionState<ActionState, FormData>(assignClientLocation, undefined)
  useActionRefresh(state)
  // Controlled so the choice never drifts on re-render; the parent keys this form by
  // the server-side location, so a refresh re-seeds it to the persisted value.
  const [value, setValue] = useState(currentLocationId ?? '')

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="clientId" value={clientId} />
      <Select
        name="locationId"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className={cn(selectClass, "w-auto")}
        aria-label="Home location for this client"
      >
        <option value="">Any location</option>
        {locations.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </Select>
      <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
        Save location
      </MiniSubmit>
      {state?.error && <span className="text-xs text-danger">{state.error}</span>}
      {state?.ok && <span className="text-xs text-brand">{state.ok}</span>}
    </form>
  )
}
