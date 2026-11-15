'use client'

import { useActionState, useState } from 'react'
import { logPastSession, type ActionState } from '@/app/actions/booking'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { addWallClockMinutes } from '@/lib/studio-time'

const DURATIONS = [30, 45, 60, 75, 90]
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * A session that happened but was never booked (O24 b, his call of 2026-11-07). Logged as done,
 * one credit, the client told quietly; record_past_session holds the rules (staff, the last 90
 * days, no clash).
 *
 * Times are studio wall-clock strings, worked out on the clock face: the latest it may start is
 * the studio's "now" the server handed down, never this browser's own clock (verify:studio-time).
 * Every field is state and the reset is cancelled, so a refusal keeps what was typed.
 */
export function LogPastForm({
  defaultStartsAt,
  now,
  clients,
  locations,
}: {
  /** "2026-11-03T10:00", studio time. */
  defaultStartsAt?: string
  now: { day: string; minutes: number }
  clients: { id: string; name: string; balance: number }[]
  locations: { id: string; name: string }[]
}) {
  const [state, action] = useActionState<ActionState, FormData>(logPastSession, undefined)
  useActionRefresh(state)
  const [clientId, setClientId] = useState('')
  const [startsAt, setStartsAt] = useState(defaultStartsAt ?? '')
  const [minutes, setMinutes] = useState(60)
  const [locationId, setLocationId] = useState('')
  const [note, setNote] = useState('')
  const endsAt = addWallClockMinutes(startsAt, minutes)
  const latest = `${now.day}T${pad(Math.floor(now.minutes / 60))}:${pad(now.minutes % 60)}`

  if (clients.length === 0) return <p className="mt-3 text-sm text-muted">No clients on your roster yet.</p>
  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="mt-3 space-y-3">
      <div>
        <Label htmlFor="lp-client">Client</Label>
        <Select id="lp-client" name="clientId" required className={selectClass} value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="" disabled>
            Pick a client
          </option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {`${c.name} — ${c.balance} left`}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="min-w-[12rem] flex-1">
          <Label htmlFor="lp-start">Started</Label>
          <Input id="lp-start" name="startsAt" type="datetime-local" required max={latest} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </div>
        <div className="w-28">
          <Label htmlFor="lp-mins">Length</Label>
          <Select id="lp-mins" className={selectClass} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {DURATIONS.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </Select>
        </div>
      </div>
      <input type="hidden" name="endsAt" value={endsAt} />
      {locations.length > 0 && (
        <div>
          <Label htmlFor="lp-loc">Location</Label>
          <Select id="lp-loc" name="locationId" className={selectClass} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
            <option value="">No location</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div>
        <Label htmlFor="lp-note">Note (optional)</Label>
        <Input id="lp-note" name="note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <p className="text-xs text-subtle">It goes in as done and uses one credit, as a booking does. They see it in the app.</p>
      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Log session</MiniSubmit>
        {state?.error && <span role="alert" className="text-sm text-danger">{state.error}</span>}
        {state?.ok && <span role="status" className="text-sm text-brand">{state.ok}</span>}
      </div>
    </form>
  )
}
