'use client'

import { useActionState } from 'react'
import { adjustCredits, type ActionState } from '@/app/actions/booking'
import { Input, MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'

// Trainer nudges a client's credit balance by +/- N (corrections, Acuity imports).
// adjust_credits() re-checks the staff role in the database.
export function AdjustCreditsForm({ clientId }: { clientId: string }) {
  const [state, action] = useActionState<ActionState, FormData>(adjustCredits, undefined)
  useActionRefresh(state)
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="clientId" value={clientId} />
      <Input
        name="amount"
        type="number"
        step="1"
        placeholder="±"
        required
        className="w-16 px-2 py-1 text-sm"
        aria-label="Credit adjustment"
      />
      <Input
        name="note"
        placeholder="note"
        className="w-28 px-2 py-1 text-sm"
        aria-label="Adjustment note"
      />
      <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
        Apply
      </MiniSubmit>
      {state?.error && <span className="text-xs text-danger">{state.error}</span>}
      {state?.ok && <span className="text-xs text-brand">{state.ok}</span>}
    </form>
  )
}
