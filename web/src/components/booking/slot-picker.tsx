'use client'

import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { requestBooking, type ActionState } from '@/app/actions/booking'
import { FieldError } from '@/components/ui/form'
import { cn } from '@/lib/utils'
import type { Slot } from '@/lib/slots'

function Submit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="w-full rounded-lg bg-brand px-4 py-2 font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
    >
      {pending ? 'Requesting…' : 'Request session'}
    </button>
  )
}

// Format a slot's instant in ITS OWN timezone (availability is location-local).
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

// Day-first booking: pick a date, then a time — far less overwhelming than a flat
// wall of every slot. Slots arrive already sorted ascending, so groups stay in order.
export function SlotPicker({ slots }: { slots: Slot[] }) {
  const [state, action] = useActionState<ActionState, FormData>(requestBooking, undefined)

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
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const activeGroup = groups.find((g) => g.key === activeKey) ?? groups[0]
  const multiLocation = new Set(slots.map((s) => s.locationId)).size > 1
  const chosen = slots.find((s) => slotKey(s) === selectedKey) ?? null

  if (slots.length === 0) return null

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="startsAt" value={chosen?.startsAt ?? ''} />
      <input type="hidden" name="endsAt" value={chosen?.endsAt ?? ''} />
      <input type="hidden" name="locationId" value={chosen?.locationId ?? ''} />

      {/* Date selector */}
      <div className="flex flex-wrap gap-2">
        {groups.map((g) => (
          <button
            type="button"
            key={g.key}
            onClick={() => {
              setActiveKey(g.key)
              setSelectedKey(null)
            }}
            className={cn(
              'rounded-lg border px-3 py-2 text-center text-sm leading-tight transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.98]',
              g.key === activeKey
                ? 'border-brand bg-brand/10 text-fg'
                : 'border-border bg-elevated text-muted hover:border-border-strong hover:text-fg',
            )}
          >
            <div>{fmt(g.sample.startsAt, g.sample.timezone, { weekday: 'short' })}</div>
            <div className="tabular-nums">
              {fmt(g.sample.startsAt, g.sample.timezone, { month: 'short', day: 'numeric' })}
            </div>
          </button>
        ))}
      </div>

      {/* Times for the active date */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(activeGroup?.slots ?? []).map((s) => (
          <button
            type="button"
            key={slotKey(s)}
            onClick={() => setSelectedKey(slotKey(s))}
            className={cn(
              'rounded-lg border px-3 py-2 text-left text-sm transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.98]',
              selectedKey === slotKey(s)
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
        ))}
      </div>

      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <Submit disabled={!chosen} />
    </form>
  )
}
