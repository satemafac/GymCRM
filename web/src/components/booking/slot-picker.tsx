'use client'

import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { requestBookings, type ActionState } from '@/app/actions/booking'
import { FieldError } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { MonthCalendar } from '@/components/booking/month-calendar'
import { cn } from '@/lib/utils'
import type { Slot } from '@/lib/slots'

function Submit({ count, disabled }: { count: number; disabled: boolean }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg bg-brand px-4 py-2 font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
    >
      {pending ? 'Requesting…' : count === 0 ? 'Request session' : `Request ${count} session${count === 1 ? '' : 's'}`}
    </button>
  )
}

const fmt = (iso: string, tz: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: tz, ...opts }).format(new Date(iso))
// Date key in the slot's OWN timezone (availability is location-local).
const dateKey = (s: Slot) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: s.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(s.startsAt))
const slotKey = (s: Slot) => `${s.startsAt}|${s.locationId ?? ''}`

// Calendar-first, MULTI-SELECT booking: pick a day on the month calendar, tap one or
// more times, request them together. Selections persist across days. Each request holds
// a credit until the trainer approves.
export function SlotPicker({ slots, clientId }: { slots: Slot[]; clientId?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(requestBookings, undefined)
  useActionRefresh(state)

  const byDate = new Map<string, Slot[]>()
  for (const s of slots) {
    const k = dateKey(s)
    const arr = byDate.get(k)
    if (arr) arr.push(s)
    else byDate.set(k, [s])
  }
  const availableDates = new Set(byDate.keys())
  const firstDate = [...availableDates].sort()[0] ?? null

  const [selectedDate, setSelectedDate] = useState<string | null>(firstDate)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const daySlots = selectedDate ? byDate.get(selectedDate) ?? [] : []
  const multiLocation = new Set(slots.map((s) => s.locationId)).size > 1
  const chosenSlots = slots
    .filter((s) => selected.has(slotKey(s)))
    .map((s) => ({ startsAt: s.startsAt, endsAt: s.endsAt, locationId: s.locationId }))
  const count = chosenSlots.length

  if (slots.length === 0) return null

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="slots" value={JSON.stringify(chosenSlots)} />
      {clientId && <input type="hidden" name="clientId" value={clientId} />}

      <MonthCalendar availableDates={availableDates} selected={selectedDate} onSelect={setSelectedDate} />

      {daySlots.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {daySlots.map((s) => {
            const key = slotKey(s)
            const isSelected = selected.has(key)
            return (
              <button
                type="button"
                key={key}
                onClick={() =>
                  setSelected((prev) => {
                    const next = new Set(prev)
                    if (next.has(key)) next.delete(key)
                    else next.add(key)
                    return next
                  })
                }
                className={cn(
                  'rounded-lg border px-3 py-2 text-left text-sm transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.98]',
                  isSelected
                    ? 'border-brand bg-brand/10 text-fg'
                    : 'border-border bg-elevated text-muted hover:border-border-strong hover:text-fg',
                )}
              >
                <div className="tabular-nums text-fg">
                  {fmt(s.startsAt, s.timezone, { hour: 'numeric', minute: '2-digit' })}
                </div>
                {multiLocation && s.locationName && (
                  <div className="text-xs text-muted">{s.locationName}</div>
                )}
              </button>
            )
          })}
        </div>
      ) : (
        <p className="text-sm text-muted">Pick an open day on the calendar above.</p>
      )}

      {count > 0 && (
        <p className="text-sm text-muted">
          {count} time{count === 1 ? '' : 's'} selected
        </p>
      )}

      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <Submit count={count} disabled={count === 0} />
    </form>
  )
}
