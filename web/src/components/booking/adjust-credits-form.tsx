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
      {/* "±" told the trainer nothing about what to type. Show the actual convention. */}
      <Input
        name="amount"
        type="number"
        step="1"
        inputMode="numeric"
        placeholder="+5"
        required
        className="w-20"
        aria-label="Credits to add, or a negative number to remove"
      />
      <Input
        name="note"
        placeholder="Reason (optional)"
        className="w-36"
        aria-label="Reason for the adjustment"
      />
      <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
        Adjust credits
      </MiniSubmit>
      {state?.error && <span className="text-xs text-danger">{state.error}</span>}
      {state?.ok && <span className="text-xs text-brand">{state.ok}</span>}
    </form>
  )
}
