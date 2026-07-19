'use client'

import { useActionState } from 'react'
import { MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import type { ActionState } from '@/app/actions/booking'

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>

// A one-click booking transition (approve / decline / cancel / complete / no-show).
// The server action + its credit RPC enforce authorization; this is just the button.
export function TransitionButton({
  action,
  bookingId,
  label,
  tone = 'default',
  confirm,
}: {
  action: Action
  bookingId: string
  label: string
  tone?: 'default' | 'primary' | 'danger'
  /** Ask first. Cancelling and no-show move credits and can't be undone in the UI. */
  confirm?: string
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(action, undefined)
  useActionRefresh(state)
  const cls =
    tone === 'primary'
      ? 'bg-brand text-brand-foreground hover:opacity-90'
      : tone === 'danger'
        ? 'border border-border text-danger hover:border-danger'
        : 'border border-border text-muted hover:border-border-strong hover:text-fg'
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault()
      }}
      className="inline-flex flex-col"
    >
      <input type="hidden" name="bookingId" value={bookingId} />
      <MiniSubmit className={cls}>{label}</MiniSubmit>
      {state?.error && <span className="mt-1 text-xs text-danger">{state.error}</span>}
    </form>
  )
}
