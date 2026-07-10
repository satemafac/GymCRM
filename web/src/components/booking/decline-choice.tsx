'use client'

import { useState } from 'react'
import { useActionState } from 'react'
import { declineBooking, type ActionState } from '@/app/actions/booking'
import { useActionRefresh } from '@/lib/use-action-refresh'

// Trainer declines a request, then decides whether that time reopens for booking or
// gets blocked. Both options restore the client's credit; "block" also carves a
// one-off availability block so the time isn't offered again.
export function DeclineChoice({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false)
  const [state, action] = useActionState<ActionState, FormData>(declineBooking, undefined)
  useActionRefresh(state)

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted transition-[transform,color,border-color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98]"
      >
        Decline
      </button>
    )
  }

  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="bookingId" value={bookingId} />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="submit"
          name="block"
          value="false"
          className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted transition-[transform,color,border-color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98]"
        >
          Decline · reopen slot
        </button>
        <button
          type="submit"
          name="block"
          value="true"
          className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-danger transition-[transform,color,border-color] duration-150 hover:border-danger active:scale-[0.98]"
        >
          Decline · block time
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg px-3 py-1.5 text-sm text-subtle transition-colors hover:text-fg"
        >
          Keep
        </button>
      </div>
      {state?.error && <span className="text-xs text-danger">{state.error}</span>}
      {state?.ok && <span className="text-xs text-brand">{state.ok}</span>}
    </form>
  )
}
