'use client'

import { useActionState, useState } from 'react'
import { requestBooking, type ActionState } from '@/app/actions/booking'
import { Input, Label, FieldError, Select } from '@/components/ui/form'
import { addWallClockMinutes } from '@/lib/studio-time'
import { useFormStatus } from 'react-dom'

function Submit() {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-brand px-4 py-2 font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
    >
      {pending ? 'Requesting…' : 'Request session'}
    </button>
  )
}

// Client picks a start + duration; endsAt is derived client-side so the server
// action receives a concrete window. The trainer then approves or declines.
// `min` is now on the studio's clock, worked out on the server: a hint for the picker, since
// request_booking refuses a past start whatever the browser lets through.
export function RequestSessionForm({ clientId, min }: { clientId?: string; min?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(requestBooking, undefined)
  const [start, setStart] = useState('')
  const [duration, setDuration] = useState('60')

  // Both ends go as typed studio time and the server reads both at the studio. Working the end
  // out with Date here read the start in the phone's own zone and sent the end as UTC.
  const endsAt = addWallClockMinutes(start, Number(duration))

  return (
    <form action={action} className="space-y-4">
      {clientId && <input type="hidden" name="clientId" value={clientId} />}
      <input type="hidden" name="startsAt" value={start} />
      <input type="hidden" name="endsAt" value={endsAt} />
      <div>
        <Label htmlFor="start">Date &amp; time</Label>
        <Input
          id="start"
          type="datetime-local"
          required
          min={min}
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="duration">Duration</Label>
        <Select
          id="duration"
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
          className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-fg outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
        >
          <option value="30">30 minutes</option>
          <option value="45">45 minutes</option>
          <option value="60">60 minutes</option>
          <option value="90">90 minutes</option>
        </Select>
      </div>
      <div>
        <Label htmlFor="note">Note (optional)</Label>
        <Input id="note" name="note" placeholder="Anything your trainer should know?" />
      </div>
      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <Submit />
    </form>
  )
}
