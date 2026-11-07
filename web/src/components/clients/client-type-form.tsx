'use client'

import { useActionState } from 'react'
import { setClientType, type ActionState } from '@/app/actions/client-type'
import { MiniSubmit, selectClass, Select } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { CLIENT_TYPE_OPTIONS, type ClientTypeValue } from '@/lib/client-type'

// How this client trains — and therefore whether they see programming at all.
//
// Explicit Save rather than submit-on-change, and matching its siblings on the roster row.
// Changing this revokes or grants access to something sold separately — the client's Workouts
// tab appears or disappears — so a stray tap on a phone should not be the whole transaction.
// setClientType re-checks staff, and a profiles trigger refuses the column to anyone who isn't.
export function ClientTypeForm({
  clientId,
  clientType,
}: {
  clientId: string
  clientType: ClientTypeValue | null
}) {
  const [state, action] = useActionState<ActionState, FormData>(setClientType, undefined)
  useActionRefresh(state)

  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-2">
      <input type="hidden" name="clientId" value={clientId} />
      <label htmlFor={`type-${clientId}`} className="text-xs text-muted">
        Trains
      </label>
      <Select
        id={`type-${clientId}`}
        name="clientType"
        defaultValue={clientType ?? ''}
        className={`${selectClass} w-32`}
      >
        {/* Only offered while unset. Null means "not decided", which reads as full access —
            once the trainer has chosen, going back to undecided is not a useful state. */}
        {!clientType && <option value="">Not set</option>}
        {CLIENT_TYPE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
        Save
      </MiniSubmit>
      {state?.error && <span className="text-xs text-danger">{state.error}</span>}
      {state?.ok && <span className="text-xs text-brand">{state.ok}</span>}
    </form>
  )
}
