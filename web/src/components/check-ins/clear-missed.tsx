'use client'

import { useActionState } from 'react'
import { dismissMissedCheckIns, type ActionState } from '@/app/actions/check-ins'
import { MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'

/**
 * "Clear" on an Overdue row (O23): the client's missed check-ins leave the tally and their to-do,
 * and stay in their history as cleared. Nothing is deleted, so it needs no confirmation.
 */
export function ClearMissed({ clientId, clientName }: { clientId: string; clientName: string }) {
  const [state, action] = useActionState<ActionState, FormData>(dismissMissedCheckIns, undefined)
  useActionRefresh(state)
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="clientId" value={clientId} />
      {state?.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
      <MiniSubmit className="border border-border font-normal text-muted hover:border-border-strong hover:text-fg">
        Clear
        <span className="sr-only">{` ${clientName}'s missed check-ins`}</span>
      </MiniSubmit>
    </form>
  )
}
