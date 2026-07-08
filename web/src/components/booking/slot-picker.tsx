'use client'

import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { requestBookings, type ActionState } from '@/app/actions/booking'
import { FieldError } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn } from '@/lib/utils'
import type { Slot } from '@/lib/slots'

function Submit({ count, disabled }: { count: number; disabled: boolean }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="w-full rounded-lg bg-brand px-4 py-2 font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
    >
      {pending ? 'Requesting…' : count === 0 ? 'Request session' : `Request ${count} session${count === 1 ? '' : 's'}`}
    </button>
  )
}

const fmt = (iso: string, tz: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: tz, ...opts }).format(new Date(iso))
const dateKey = (s: Slot) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: s.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(s.startsAt))
const slotKey = (s: Slot) => `${s.startsAt}|${s.locationId ?? ''}`

const btn =
  'rounded-lg border transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.98]'
const on = 'border-brand bg-brand/10 text-fg'
const off = 'border-border bg-elevated text-muted hover:border-border-strong hover:text-fg'

// Day-first, MULTI-SELECT booking: pick a date, tap one or more times (selections
// persist across dates), then request them all at once. Each request holds a credit
// until the trainer approves (declines restore it).
export function SlotPicker({ slots }: { slots: Slot[] }) {
  const [state, action] = useActionState<ActionState, FormData>(requestBookings, undefined)

  const groups: { key: string; sample: Slot; slots: Slot[] }[] = []
  const byKey = new Map<string, (typeof groups)[number]>()
  for (const s of slots) {
    const k = dateKey(s)
    let g = byKey.get(k)
    if (!g) {
      g = { key: k, sample: s, slots: [] }
      byKey.set(k, g)
      groups.push(g)
    }
    g.slots.push(s)
  }

  const [activeKey, setActiveKey] = useState(groups[0]?.key ?? '')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  useActionRefresh(state) // repaint balance / upcoming after a request
  const activeGroup = groups.find((g) => g.key === activeKey) ?? groups[0]
  const multiLocation = new Set(slots.map((s) => s.locationId)).size > 1

  // Derive from the CURRENT slots: after a request + refresh the booked slots drop
  // out of `slots`, so the count/payload self-correct without clearing state.
  const chosenSlots = slots
    .filter((s) => selected.has(slotKey(s)))
    .map((s) => ({ startsAt: s.startsAt, endsAt: s.endsAt, locationId: s.locationId }))
  const count = chosenSlots.length

  if (slots.length === 0) return null

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="slots" value={JSON.stringify(chosenSlots)} />

      {/* Date selector (selections persist when you switch days) */}
      <div className="flex flex-wrap gap-2">
        {groups.map((g) => (
          <button
            type="button"
            key={g.key}
            onClick={() => setActiveKey(g.key)}
            className={cn(btn, 'px-3 py-2 text-center text-sm leading-tight', g.key === activeKey ? on : off)}
          >
            <div>{fmt(g.sample.startsAt, g.sample.timezone, { weekday: 'short' })}</div>
            <div className="tabular-nums">
              {fmt(g.sample.startsAt, g.sample.timezone, { month: 'short', day: 'numeric' })}
            </div>
          </button>
        ))}
      </div>

      {/* Times for the active date — tap to toggle */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(activeGroup?.slots ?? []).map((s) => {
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
              className={cn(btn, 'px-3 py-2 text-left text-sm', isSelected ? on : off)}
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
