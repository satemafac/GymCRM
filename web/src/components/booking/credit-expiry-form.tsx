'use client'

import { useActionState } from 'react'
import { setCreditDeadline, type ActionState } from '@/app/actions/booking'
import { Input, MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'

// Extend or lift a client's credit expiry. set_credit_deadline() re-checks the staff role in
// the database, so this form is a convenience, not the boundary.
//
// Collapsed behind a <details> because it is the exception, not the routine: the sweep
// handles the default and this is only reached when the trainer decides someone deserves
// longer. Surfacing it inline would put "change the rules" next to "adjust the balance" at
// equal weight, which is the wrong emphasis for a policy the waiver now states.
export function CreditExpiryForm({
  clientId,
  expiresAt,
}: {
  clientId: string
  /** ISO instant, or null when the balance doesn't expire. */
  expiresAt: string | null
}) {
  const [state, action] = useActionState<ActionState, FormData>(setCreditDeadline, undefined)
  useActionRefresh(state)

  // <input type="date"> wants yyyy-mm-dd. Slice the ISO rather than re-formatting: the
  // deadline was stored as end-of-day in the studio zone, so its UTC date is already the
  // right calendar day for anywhere in the Americas.
  const current = expiresAt ? expiresAt.slice(0, 10) : ''

  return (
    <details className="w-full text-right">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center px-1 text-xs text-muted transition-colors hover:text-fg">
        {expiresAt ? 'Change expiry' : 'Set expiry'}
      </summary>
      <form action={action} className="mt-1 flex flex-wrap items-center justify-end gap-2">
        <input type="hidden" name="clientId" value={clientId} />
        <Input
          name="until"
          type="date"
          defaultValue={current}
          className="w-40 tabular-nums"
          aria-label="Credits expire on"
        />
        <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
          Save
        </MiniSubmit>
        {state?.error && <span className="text-xs text-danger">{state.error}</span>}
        {state?.ok && <span className="text-xs text-brand">{state.ok}</span>}
      </form>
      <p className="mt-1 text-right text-xs text-subtle">Clear the date so they never expire.</p>
    </details>
  )
}
