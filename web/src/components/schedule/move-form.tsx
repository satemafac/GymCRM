'use client'

import { useActionState, useState } from 'react'
import { moveBooking, type ActionState } from '@/app/actions/booking'
import { Input, Label, MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { addWallClockMinutes } from '@/lib/studio-time'

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Move a confirmed session to another time (O24 c), ahead or back. It keeps its length, its credit
 * and everything else; move_booking holds the clash rules and re-arms the reminder. A wall-clock
 * string worked out on the clock face, never through this browser's Date (verify:studio-time).
 */
export function MoveForm({ bookingId, day, startMin, endMin }: { bookingId: string; day: string; startMin: number; endMin: number }) {
  const [state, action] = useActionState<ActionState, FormData>(moveBooking, undefined)
  useActionRefresh(state)
  const minutes = endMin - startMin
  const [startsAt, setStartsAt] = useState(`${day}T${pad(Math.floor(startMin / 60))}:${pad(startMin % 60)}`)
  const endsAt = addWallClockMinutes(startsAt, minutes)

  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="space-y-2 rounded-lg border border-border p-3">
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="endsAt" value={endsAt} />
      <div>
        <Label htmlFor={`mv-${bookingId}`}>New time</Label>
        <Input id={`mv-${bookingId}`} name="startsAt" type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
      </div>
      <p className="text-xs text-subtle">
        {`Keeps its ${minutes} minutes and its credit. If the new time is still ahead, they're told.`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="border border-border text-fg hover:border-border-strong">Move</MiniSubmit>
        {state?.error && <span role="alert" className="text-sm text-danger">{state.error}</span>}
        {state?.ok && <span role="status" className="text-sm text-brand">{state.ok}</span>}
      </div>
    </form>
  )
}
