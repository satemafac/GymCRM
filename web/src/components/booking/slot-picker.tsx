'use client'

import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { requestBooking, type ActionState } from '@/app/actions/booking'
import { FieldError } from '@/components/ui/form'
import { formatDateTime, cn } from '@/lib/utils'
import type { Slot } from '@/lib/slots'

function Submit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="w-full rounded-lg bg-brand px-4 py-2 font-medium text-brand-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
    >
      {pending ? 'Requesting…' : 'Request session'}
    </button>
  )
}

// Client picks an open slot (generated from the trainer's availability) and requests it.
export function SlotPicker({ slots }: { slots: Slot[] }) {
  const [state, action] = useActionState<ActionState, FormData>(requestBooking, undefined)
  const [selected, setSelected] = useState<number | null>(null)
  const chosen = selected !== null ? slots[selected] : null

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="startsAt" value={chosen?.startsAt ?? ''} />
      <input type="hidden" name="endsAt" value={chosen?.endsAt ?? ''} />
      <input type="hidden" name="locationId" value={chosen?.locationId ?? ''} />

      <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
        {slots.map((s, i) => (
          <button
            type="button"
            key={`${s.startsAt}-${s.locationId}`}
            onClick={() => setSelected(i)}
            className={cn(
              'rounded-lg border px-3 py-2 text-left text-sm transition-colors',
              selected === i
                ? 'border-brand bg-brand/10 text-fg'
                : 'border-border bg-elevated text-muted hover:border-border-strong hover:text-fg',
            )}
          >
            <div className="text-fg">{formatDateTime(s.startsAt, s.timezone)}</div>
            {s.locationName && <div className="text-xs text-muted">{s.locationName}</div>}
          </button>
        ))}
      </div>

      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <Submit disabled={!chosen} />
    </form>
  )
}
