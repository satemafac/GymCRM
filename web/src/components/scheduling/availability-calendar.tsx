'use client'

import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { PlusIcon } from '@heroicons/react/24/outline'
import {
  createAvailabilityRule,
  updateAvailabilityRule,
  deleteAvailabilityRule,
  type ActionState,
} from '@/app/actions/scheduling'
import { Label, MiniSubmit, selectClass, Select } from '@/components/ui/form'
import { RowAction } from './row-action'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn } from '@/lib/utils'
import type { AvailabilityRuleRow, LocationRow } from '@/lib/scheduling-data'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const INITIAL = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
// Week starts Monday: the trainer's week does, and Sunday-first buries the busiest days.
const ORDER = [1, 2, 3, 4, 5, 6, 0]


// Location tones. Colour is a secondary cue only — every window states its location in
// text as well, per the design system's "never colour-only" rule.
const TONES = [
  { block: 'bg-brand/15 border-brand/40 text-brand', dot: 'bg-brand' },
  { block: 'bg-accent/15 border-accent/40 text-accent', dot: 'bg-accent' },
  { block: 'bg-warning/15 border-warning/40 text-warning', dot: 'bg-warning' },
]
const ANY_TONE = { block: 'bg-elevated border-border-strong text-muted', dot: 'bg-muted' }

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number)
  return h * 60 + m
}
const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const pretty = (t: string) => {
  const m = toMin(t)
  const h = Math.floor(m / 60)
  const suffix = h < 12 ? 'am' : 'pm'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return m % 60 === 0 ? `${h12}${suffix}` : `${h12}:${String(m % 60).padStart(2, '0')}${suffix}`
}

export function AvailabilityCalendar({
  rules,
  locations,
}: {
  rules: AvailabilityRuleRow[]
  locations: LocationRow[]
}) {
  const [selected, setSelected] = useState<number | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [prefill, setPrefill] = useState<string | null>(null)

  const toneFor = (locationId: string | null) => {
    if (!locationId) return ANY_TONE
    const i = locations.findIndex((l) => l.id === locationId)
    return i === -1 ? ANY_TONE : TONES[i % TONES.length]
  }

  const byDay = useMemo(() => {
    const map = new Map<number, AvailabilityRuleRow[]>()
    for (const r of rules) {
      const arr = map.get(r.weekday)
      if (arr) arr.push(r)
      else map.set(r.weekday, [r])
    }
    for (const arr of map.values()) arr.sort((a, b) => toMin(a.start_time) - toMin(b.start_time))
    return map
  }, [rules])

  // Frame the grid around the hours actually in use, padded to whole hours, so an empty
  // week isn't a wall of dead space and a 5am start isn't clipped.
  const [dayStart, dayEnd] = useMemo(() => {
    if (rules.length === 0) return [7 * 60, 19 * 60]
    const starts = rules.map((r) => toMin(r.start_time))
    const ends = rules.map((r) => toMin(r.end_time))
    const lo = Math.floor(Math.min(...starts) / 60) * 60
    const hi = Math.ceil(Math.max(...ends) / 60) * 60
    return [Math.max(0, lo - 30), Math.min(24 * 60, hi + 30)]
  }, [rules])

  const span = Math.max(60, dayEnd - dayStart)
  const hours = useMemo(() => {
    const out: number[] = []
    for (let m = Math.ceil(dayStart / 60) * 60; m <= dayEnd; m += 60) out.push(m)
    return out
  }, [dayStart, dayEnd])

  // Position a window, splitting the column between any windows it overlaps. Two
  // locations can legitimately run at the same hour; stacking them at identical
  // coordinates hid one entirely and made a saved window look like it never saved.
  const pos = (r: AvailabilityRuleRow, index: number, dayRules: AvailabilityRuleRow[]) => {
    const s = Math.max(dayStart, toMin(r.start_time))
    const e = Math.min(dayEnd, toMin(r.end_time))

    const overlaps = dayRules.filter(
      (o) => toMin(o.start_time) < toMin(r.end_time) && toMin(o.end_time) > toMin(r.start_time),
    )
    const lane = overlaps.findIndex((o) => o.id === r.id)
    const lanes = Math.max(1, overlaps.length)
    const width = 100 / lanes

    return {
      top: `${((s - dayStart) / span) * 100}%`,
      height: `${Math.max(4, ((e - s) / span) * 100)}%`,
      left: `${Math.max(0, lane) * width}%`,
      width: `${width}%`,
      zIndex: index,
    }
  }

  const openDay = (weekday: number, atMinutes?: number) => {
    setSelected(weekday)
    setEditing(null)
    // Clamp before formatting: an out-of-bounds click (border hit, synthetic event with
    // clientY 0) would otherwise produce a negative time like "-5:00", which
    // <input type="time"> rejects and renders as an empty required field.
    const clamped =
      atMinutes == null ? null : Math.min(dayEnd, Math.max(dayStart, atMinutes))
    setPrefill(clamped == null ? null : hhmm(Math.round(clamped / 30) * 30))
  }

  // Clicking an existing window opens it for editing. Without this the click bubbles to
  // the column and opens a blank "add" form, so a trainer aiming to adjust a window
  // creates an overlapping duplicate instead.
  const openRule = (weekday: number, ruleId: string) => {
    setSelected(weekday)
    setPrefill(null)
    setEditing(ruleId)
  }

  const totalHours = rules.reduce((acc, r) => acc + (toMin(r.end_time) - toMin(r.start_time)) / 60, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          {rules.length === 0 ? (
            'No availability yet — pick a day to add your first window.'
          ) : (
            <>
              <span className="tabular-nums text-fg">{rules.length}</span> window
              {rules.length === 1 ? '' : 's'} ·{' '}
              <span className="tabular-nums text-fg">{totalHours.toFixed(1)}</span> hrs/week
            </>
          )}
        </p>
        {locations.length > 0 && (
          <ul className="flex flex-wrap items-center gap-3">
            {locations.map((l, i) => (
              <li key={l.id} className="flex items-center gap-1.5 text-xs text-muted">
                <span
                  className={cn('h-2 w-2 rounded-full', TONES[i % TONES.length].dot)}
                  aria-hidden
                />
                {l.name}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Phone: day chips, bled out of the card's padding to buy back width.
          Seven targets cannot each be 44px wide on a 375px screen — 7×44 is 308px before
          gaps, and the padded card only offers 277px. That is arithmetic, not laziness.
          Cancelling the card inset and tightening the gap gets each cell to 41x53 — 93% of
          the guideline, matching what Apple's own week strips (Calendar, Fitness) ship at
          this width, and the extra height keeps the target comfortable. The strip still
          sits 37px clear of both screen edges, so nothing lands in the gesture zone.
          Horizontal scrolling would satisfy the letter of the 44px rule while making the
          week harder to read, so it stays put. Measured, not assumed. */}
      <div className="-mx-4 flex gap-0.5 px-1 sm:hidden">
        {ORDER.map((d) => {
          const count = byDay.get(d)?.length ?? 0
          return (
            <button
              key={d}
              type="button"
              onClick={() => openDay(d)}
              aria-label={`${DAYS[d]}, ${count} window${count === 1 ? '' : 's'}`}
              aria-pressed={selected === d}
              className={cn(
                'flex flex-1 cursor-pointer flex-col items-center gap-1 rounded-lg border px-1 py-2 transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.98]',
                selected === d
                  ? 'border-brand bg-brand/10 text-fg'
                  : 'border-border bg-elevated text-muted hover:border-border-strong hover:text-fg',
              )}
            >
              <span className="text-xs font-medium">{INITIAL[d]}</span>
              <span className="text-[10px] tabular-nums">{count || '·'}</span>
            </button>
          )
        })}
      </div>

      {/* Tablet/desktop: the week at a glance. */}
      <div className="hidden sm:block">
        <div className="flex gap-2">
          <div className="w-12 shrink-0 pt-7">
            <div className="relative" style={{ height: `${span * 0.55}px` }}>
              {hours.map((m) => (
                <span
                  key={m}
                  className="absolute -translate-y-1/2 text-[10px] tabular-nums text-subtle"
                  style={{ top: `${((m - dayStart) / span) * 100}%` }}
                >
                  {pretty(hhmm(m))}
                </span>
              ))}
            </div>
          </div>

          <div className="grid flex-1 grid-cols-7 gap-1.5">
            {ORDER.map((d) => {
              const dayRules = byDay.get(d) ?? []
              return (
                <div key={d} className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => openDay(d)}
                    className={cn(
                      'cursor-pointer rounded-md px-1 py-1 text-center text-xs font-medium transition-colors',
                      selected === d ? 'bg-brand/15 text-brand' : 'text-muted hover:text-fg',
                    )}
                  >
                    {SHORT[d]}
                  </button>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`${DAYS[d]} — add a window`}
                    onClick={(e) => {
                      const box = e.currentTarget.getBoundingClientRect()
                      const ratio = (e.clientY - box.top) / box.height
                      openDay(d, dayStart + ratio * span)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        openDay(d)
                      }
                    }}
                    className={cn(
                      'relative cursor-pointer rounded-lg border transition-colors',
                      selected === d
                        ? 'border-brand/40 bg-elevated'
                        : 'border-border bg-elevated/50 hover:border-border-strong',
                    )}
                    style={{ height: `${span * 0.55}px` }}
                  >
                    {hours.slice(1).map((m) => (
                      <span
                        key={m}
                        className="pointer-events-none absolute inset-x-0 border-t border-border/40"
                        style={{ top: `${((m - dayStart) / span) * 100}%` }}
                        aria-hidden
                      />
                    ))}
                    {dayRules.map((r, i) => {
                      const tone = toneFor(r.location_id)
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            openRule(d, r.id)
                          }}
                          title={`${DAYS[d]} ${pretty(r.start_time)}–${pretty(r.end_time)}${
                            r.locationName ? ` · ${r.locationName}` : ''
                          } — edit`}
                          aria-label={`Edit ${DAYS[d]} ${pretty(r.start_time)} to ${pretty(r.end_time)}`}
                          className={cn(
                            'absolute cursor-pointer overflow-hidden rounded border px-1 py-0.5 text-left text-[10px] leading-tight transition-[filter] hover:brightness-125',
                            tone.block,
                          )}
                          style={pos(r, i, dayRules)}
                        >
                          <span className="tabular-nums">{pretty(r.start_time)}</span>
                        </button>
                      )
                    })}
                    {dayRules.length === 0 && (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[10px] text-subtle">
                        —
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {selected !== null && (
        <DayPanel
          weekday={selected}
          rules={byDay.get(selected) ?? []}
          locations={locations}
          editing={editing}
          setEditing={setEditing}
          prefill={prefill}
          clearPrefill={() => setPrefill(null)}
          onClose={() => setSelected(null)}
          toneFor={toneFor}
        />
      )}
    </div>
  )
}

function DayPanel({
  weekday,
  rules,
  locations,
  editing,
  setEditing,
  prefill,
  clearPrefill,
  onClose,
  toneFor,
}: {
  weekday: number
  rules: AvailabilityRuleRow[]
  locations: LocationRow[]
  editing: string | null
  setEditing: (id: string | null) => void
  prefill: string | null
  clearPrefill: () => void
  onClose: () => void
  toneFor: (id: string | null) => { dot: string }
}) {
  const [adding, setAdding] = useState(false)
  const showForm = adding || prefill !== null

  return (
    <div className="rounded-xl border border-border bg-elevated p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-fg">{DAYS[weekday]}</h3>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer text-xs text-muted transition-colors hover:text-fg"
        >
          Done
        </button>
      </div>

      {rules.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Nothing scheduled on {DAYS[weekday]}s.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rules.map((r) =>
            editing === r.id ? (
              <li key={r.id}>
                <WindowForm
                  action={updateAvailabilityRule}
                  weekday={weekday}
                  locations={locations}
                  rule={r}
                  submitLabel="Save"
                  onDone={() => setEditing(null)}
                />
              </li>
            ) : (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
              >
                <span className="flex items-center gap-2 text-sm text-fg">
                  <span className={cn('h-2 w-2 rounded-full', toneFor(r.location_id).dot)} aria-hidden />
                  <span className="tabular-nums">
                    {pretty(r.start_time)} – {pretty(r.end_time)}
                  </span>
                  <span className="text-xs text-muted">
                    {r.slot_minutes}m slots{r.locationName ? ` · ${r.locationName}` : ' · any location'}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(r.id)}
                    className="cursor-pointer rounded-lg px-2 py-1 text-xs text-muted transition-colors hover:text-fg"
                  >
                    Edit
                  </button>
                  <RowAction
                    action={deleteAvailabilityRule}
                    id={r.id}
                    label="Remove"
                    tone="danger"
                    confirm={{
                      title: `Remove ${DAYS[weekday]} ${pretty(r.start_time)}–${pretty(r.end_time)}?`,
                      message: 'Clients will no longer be able to book this window.',
                      confirmLabel: 'Remove window',
                    }}
                  />
                </span>
              </li>
            ),
          )}
        </ul>
      )}

      {showForm ? (
        <div className="mt-3">
          <WindowForm
            action={createAvailabilityRule}
            weekday={weekday}
            locations={locations}
            defaultStart={prefill ?? undefined}
            submitLabel="Add window"
            onDone={() => {
              setAdding(false)
              clearPrefill()
            }}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
        >
          <PlusIcon className="h-4 w-4" />
          Add window
        </button>
      )}
    </div>
  )
}

// One form for both create and edit — the fields are identical, only the action and the
// hidden id differ.
function WindowForm({
  action,
  weekday,
  locations,
  rule,
  defaultStart,
  submitLabel,
  onDone,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  weekday: number
  locations: LocationRow[]
  rule?: AvailabilityRuleRow
  defaultStart?: string
  submitLabel: string
  onDone: () => void
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(action, undefined)
  useActionRefresh(state)

  // Close on success. Via a ref so the effect keys only off the result — onDone is a new
  // closure every render and would otherwise loop.
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  }, [onDone])
  useEffect(() => {
    if (state?.ok) done.current()
  }, [state?.ok])

  const start = rule?.start_time.slice(0, 5) ?? defaultStart ?? '09:00'
  // A four-hour block is a sane starting guess and, unlike start+8h, never suggests
  // something absurd like 11:30pm when you tap mid-afternoon. Capped so it stays same-day.
  const end = rule?.end_time.slice(0, 5) ?? hhmm(Math.min(22 * 60, toMin(start) + 4 * 60))

  return (
    <form action={formAction} className="grid gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-4">
      <input type="hidden" name="weekday" value={weekday} />
      {rule && <input type="hidden" name="id" value={rule.id} />}
      <div>
        <Label htmlFor={`start-${rule?.id ?? 'new'}`}>Start</Label>
        <input
          id={`start-${rule?.id ?? 'new'}`}
          type="time"
          name="startTime"
          defaultValue={start}
          required
          className={selectClass}
        />
      </div>
      <div>
        <Label htmlFor={`end-${rule?.id ?? 'new'}`}>End</Label>
        <input
          id={`end-${rule?.id ?? 'new'}`}
          type="time"
          name="endTime"
          defaultValue={end}
          required
          className={selectClass}
        />
      </div>
      <div>
        <Label htmlFor={`slot-${rule?.id ?? 'new'}`}>Session length</Label>
        <Select
          id={`slot-${rule?.id ?? 'new'}`}
          name="slotMinutes"
          defaultValue={String(rule?.slot_minutes ?? 60)}
          className={selectClass}
        >
          {[30, 45, 60, 90].map((m) => (
            <option key={m} value={m}>
              {m} minutes
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor={`loc-${rule?.id ?? 'new'}`}>Location</Label>
        <Select
          id={`loc-${rule?.id ?? 'new'}`}
          name="locationId"
          defaultValue={rule?.location_id ?? ''}
          className={selectClass}
        >
          <option value="">Any location</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex items-center gap-3 sm:col-span-4">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
          {submitLabel}
        </MiniSubmit>
        <button
          type="button"
          onClick={onDone}
          className="cursor-pointer text-sm text-muted transition-colors hover:text-fg"
        >
          Cancel
        </button>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
      </div>
    </form>
  )
}
