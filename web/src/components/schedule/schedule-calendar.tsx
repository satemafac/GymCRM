'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { ArrowPathIcon, CalendarDaysIcon, PlusIcon } from '@heroicons/react/24/outline'
import { approveBooking, cancelBooking, completeBooking, markNoShow } from '@/app/actions/booking'
import { BookClientForm } from '@/components/booking/book-client-form'
import { DeclineChoice } from '@/components/booking/decline-choice'
import { TransitionButton } from '@/components/booking/transition-button'
import { LogPastForm } from '@/components/schedule/log-past-form'
import { MoveForm } from '@/components/schedule/move-form'
import { clockText, dayText, slotAt, type Placed } from '@/lib/calendar'
import { cn } from '@/lib/utils'

// The trainer's week (O19): every session and block of time off, placed on the studio's clock by
// the server (lib/calendar.ts) — this only draws the minutes it is handed. A desktop sees a
// Monday-to-Sunday grid with the selected session or a booking form beside it; a phone sees a
// week strip and one day's agenda, because seven columns at 375px are seven unreadable slivers.

const HOUR_PX = 64
const MIN_BLOCK_PX = 28

// 'log' is a session that already happened (O24 b): a past slot opens it instead of booking.
type Panel = { kind: 'item'; id: string } | { kind: 'book'; startsAt?: string } | { kind: 'log'; startsAt?: string } | null

const STATUS_WORD: Record<string, string | null> = {
  confirmed: null,
  requested: 'Requested',
  completed: 'Done',
  no_show: 'No-show',
}

// Tone carries the state at a glance; the word says it for anyone who cannot see the tone.
function blockTone(p: Placed): string {
  if (p.kind === 'timeoff') return 'border-border bg-elevated/70 text-subtle'
  switch (p.status) {
    case 'requested':
      return 'border-dashed border-accent/70 bg-accent/10 text-fg'
    case 'completed':
      return 'border-border bg-elevated text-muted'
    case 'no_show':
      return 'border-danger/50 bg-danger/10 text-muted'
    default:
      return 'border-brand/50 bg-brand/15 text-fg'
  }
}

function describe(p: Placed): string {
  if (p.kind === 'timeoff') return `Time off, ${dayText(p.day, true)}, ${p.timeText}${p.reason ? `, ${p.reason}` : ''}`
  const word = STATUS_WORD[p.status] ?? 'Confirmed'
  return `${p.clientName}, ${dayText(p.day, true)}, ${p.timeText}, ${word.toLowerCase()}${p.locationName ? `, ${p.locationName}` : ''}`
}

export type CalendarDay = { day: string; isToday: boolean; isPast: boolean }

export function ScheduleCalendar({
  days,
  placed,
  startHour,
  endHour,
  now,
  clients,
  locations,
}: {
  days: CalendarDay[]
  placed: Record<string, Placed[]>
  startHour: number
  endHour: number
  /** The studio's day and minute now — the line across today, and where booking stops. */
  now: { day: string; minutes: number }
  clients: { id: string; name: string; balance: number }[]
  locations: { id: string; name: string }[]
}) {
  const [panel, setPanel] = useState<Panel>(null)
  const [phoneDay, setPhoneDay] = useState(() => days.find((d) => d.isToday)?.day ?? days[0].day)
  const all = Object.values(placed).flat()
  const selected = panel?.kind === 'item' ? (all.find((p) => p.id === panel.id) ?? null) : null
  // A session cancelled from its own panel leaves the week: the panel goes with it.
  const shown: Panel = panel?.kind === 'item' && !selected ? null : panel

  const sessions = all.filter((p) => p.kind === 'session')
  const requests = sessions.filter((p) => p.kind === 'session' && p.status === 'requested').length

  // The first free half hour from now, for "Book a client in" on today; 9 AM on a day ahead.
  const defaultSlot = (day: string) => (day === now.day ? slotAt(day, now.minutes + 30) : `${day}T09:00`)
  // For "Log a past session": an hour ago on today, 9 AM on a day gone by.
  const pastSlot = (day: string) => (day === now.day ? slotAt(day, Math.max(0, now.minutes - 60)) : `${day}T09:00`)

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-6">
      {/* ---- desktop: the week as a grid ---------------------------------------------------- */}
      <div className="hidden lg:block">
        <WeekGrid
          days={days}
          placed={placed}
          startHour={startHour}
          endHour={endHour}
          now={now}
          selectedId={selected?.id ?? null}
          onSelect={(id) => setPanel({ kind: 'item', id })}
          onEmptySlot={(startsAt, past) => setPanel({ kind: past ? 'log' : 'book', startsAt })}
        />
      </div>

      <aside className="hidden lg:block">
        <div className="sticky top-4 space-y-4 rounded-2xl border border-border bg-card p-4">
          {shown?.kind === 'item' && selected ? (
            <ItemPanel item={selected} now={now} onClose={() => setPanel(null)} />
          ) : shown?.kind === 'book' ? (
            <BookPanel
              key={shown.startsAt ?? 'none'}
              startsAt={shown.startsAt}
              clients={clients}
              locations={locations}
              onClose={() => setPanel(null)}
            />
          ) : shown?.kind === 'log' ? (
            <LogPanel
              key={shown.startsAt ?? 'none'}
              startsAt={shown.startsAt}
              now={now}
              clients={clients}
              locations={locations}
              onClose={() => setPanel(null)}
            />
          ) : (
            <WeekSummary
              sessions={sessions.length}
              requests={requests}
              onBook={() => setPanel({ kind: 'book', startsAt: defaultSlot(days.find((d) => d.isToday)?.day ?? days[0].day) })}
            />
          )}
        </div>
      </aside>

      {/* ---- phone: a week strip and one day ------------------------------------------------- */}
      <div className="space-y-4 lg:hidden">
        <div role="tablist" aria-label="Day of the week" className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            const count = (placed[d.day] ?? []).filter((p) => p.kind === 'session').length
            const on = d.day === phoneDay
            return (
              <button
                key={d.day}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setPhoneDay(d.day)
                  setPanel(null)
                }}
                className={cn(
                  'flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-lg border text-xs transition-colors',
                  on ? 'border-brand bg-brand/15 text-fg' : 'border-border bg-elevated text-muted hover:border-border-strong',
                )}
              >
                <span className={cn(d.isToday && 'font-semibold text-brand')}>{dayText(d.day)}</span>
                <span className="tabular-nums">{count > 0 ? `${count}` : '·'}</span>
              </button>
            )
          })}
        </div>
        <DayAgenda
          day={phoneDay}
          items={placed[phoneDay] ?? []}
          now={now}
          isPast={days.find((d) => d.day === phoneDay)?.isPast ?? false}
          isToday={phoneDay === now.day}
          booking={shown?.kind === 'book'}
          onBook={() => setPanel({ kind: 'book', startsAt: defaultSlot(phoneDay) })}
          onCloseBook={() => setPanel(null)}
          bookStartsAt={shown?.kind === 'book' ? shown.startsAt : undefined}
          logging={shown?.kind === 'log'}
          onLog={() => setPanel({ kind: 'log', startsAt: pastSlot(phoneDay) })}
          logStartsAt={shown?.kind === 'log' ? shown.startsAt : undefined}
          clients={clients}
          locations={locations}
        />
      </div>
    </div>
  )
}

function WeekGrid({
  days,
  placed,
  startHour,
  endHour,
  now,
  selectedId,
  onSelect,
  onEmptySlot,
}: {
  days: CalendarDay[]
  placed: Record<string, Placed[]>
  startHour: number
  endHour: number
  now: { day: string; minutes: number }
  selectedId: string | null
  onSelect: (id: string) => void
  /** A slot's studio time, and whether it has already gone (log it) rather than ahead (book it). */
  onEmptySlot: (startsAt: string, past: boolean) => void
}) {
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i)
  const height = (endHour - startHour) * HOUR_PX
  const y = (minutes: number) => ((minutes - startHour * 60) * HOUR_PX) / 60

  return (
    <div className="rounded-2xl border border-border bg-card p-2">
      <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
        <div />
        {days.map((d) => (
          <div
            key={d.day}
            className={cn('px-1 pb-2 text-center text-xs', d.isToday ? 'font-semibold text-brand' : 'text-muted')}
          >
            {dayText(d.day)}
          </div>
        ))}

        <div className="relative" style={{ height }}>
          {hours.map((h) => (
            <span
              key={h}
              className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-subtle"
              style={{ top: y(h * 60) }}
            >
              {h === startHour ? '' : clockText(h * 60).replace(':00', '')}
            </span>
          ))}
        </div>

        {days.map((d) => (
          <div
            key={d.day}
            className={cn('relative cursor-pointer border-l border-border', d.isPast && 'bg-elevated/30')}
            style={{ height }}
            // An empty slot ahead books a client in at that time; one that has gone logs a session
            // that happened (O24 b) — mouse only; the keyboard has the buttons beside the grid.
            onClick={(e) => {
              if (e.target !== e.currentTarget) return
              const minutes = startHour * 60 + (e.nativeEvent.offsetY / HOUR_PX) * 60
              onEmptySlot(slotAt(d.day, minutes), d.isPast || (d.isToday && minutes < now.minutes))
            }}
          >
            {hours.map((h) => (
              <div
                key={h}
                aria-hidden
                className="pointer-events-none absolute inset-x-0 border-t border-border/60"
                style={{ top: y(h * 60) }}
              />
            ))}

            {(placed[d.day] ?? []).map((p) => {
              const top = y(Math.max(p.startMin, startHour * 60))
              const h = Math.max(y(Math.min(p.endMin, endHour * 60)) - top, MIN_BLOCK_PX)
              const word = p.kind === 'session' ? STATUS_WORD[p.status] : 'Time off'
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-label={describe(p)}
                  aria-pressed={selectedId === p.id}
                  onClick={() => onSelect(p.id)}
                  className={cn(
                    'absolute overflow-hidden rounded-md border px-1.5 py-1 text-left text-xs leading-tight transition-[transform,box-shadow] duration-150 active:scale-[0.98]',
                    'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
                    blockTone(p),
                    selectedId === p.id && 'ring-2 ring-brand/70',
                  )}
                  style={{
                    top,
                    height: h,
                    left: `calc(${(p.lane / p.lanes) * 100}% + 2px)`,
                    width: `calc(${100 / p.lanes}% - 4px)`,
                  }}
                >
                  {/* A first name fits a seventh of the width; the full name is in the label and the panel. */}
                  <span className="block truncate font-medium">{p.kind === 'session' ? p.clientName.split(' ')[0] : (p.reason ?? 'Time off')}</span>
                  <span className="block truncate tabular-nums text-[11px] opacity-80">{clockText(p.startMin)}</span>
                  {word && h >= 52 && <span className="block truncate text-[11px] opacity-80">{word}</span>}
                </button>
              )
            })}

            {d.isToday && now.minutes >= startHour * 60 && now.minutes <= endHour * 60 && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-danger"
                style={{ top: y(now.minutes) }}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function WeekSummary({ sessions, requests, onBook }: { sessions: number; requests: number; onBook: () => void }) {
  return (
    <div className="space-y-3">
      <h2 className="text-base font-medium text-fg">This week</h2>
      <p className="text-sm tabular-nums text-muted">
        {`${sessions} ${sessions === 1 ? 'session' : 'sessions'}`}
        {requests > 0 ? ` · ${requests} waiting on you` : ''}
      </p>
      <BookButton onClick={onBook} />
      <p className="text-xs text-subtle">Tap a session to see it or move it. Tap an empty time ahead to book a client in, or one that has gone to log a session that happened.</p>
    </div>
  )
}

function BookButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98]"
    >
      <PlusIcon className="h-4 w-4" aria-hidden />
      Book a client in
    </button>
  )
}

function BookPanel({
  startsAt,
  clients,
  locations,
  onClose,
}: {
  startsAt?: string
  clients: { id: string; name: string; balance: number }[]
  locations: { id: string; name: string }[]
  onClose: () => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-medium text-fg">Book a client in</h2>
        <CloseButton onClick={onClose} />
      </div>
      <BookClientForm clients={clients} locations={locations} defaultStartsAt={startsAt} open summary="Session details" />
    </div>
  )
}

function LogPanel({
  startsAt,
  now,
  clients,
  locations,
  onClose,
}: {
  startsAt?: string
  now: { day: string; minutes: number }
  clients: { id: string; name: string; balance: number }[]
  locations: { id: string; name: string }[]
  onClose: () => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-medium text-fg">Log a past session</h2>
        <CloseButton onClick={onClose} />
      </div>
      <LogPastForm defaultStartsAt={startsAt} now={now} clients={clients} locations={locations} />
    </div>
  )
}

function CloseButton({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-sm text-muted transition-colors hover:text-fg"
    >
      {label}
    </button>
  )
}

/** One session (or block of time off): who, when, where, and what can be done with it. */
function ItemPanel({
  item,
  now,
  onClose,
  level = 2,
}: {
  item: Placed
  now: { day: string; minutes: number }
  /** Given in the side panel, which also takes focus; the phone's agenda lists items in place. */
  onClose?: () => void
  level?: 2 | 3
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [moving, setMoving] = useState(false)
  const H = level === 3 ? 'h3' : 'h2'
  const inPanel = !!onClose
  // Choosing a block moves focus here, so a keyboard or screen-reader user lands on what opened —
  // once per item: a background refresh re-renders this and must not pull focus back.
  useEffect(() => {
    if (inPanel) heading.current?.focus()
  }, [item.id, inPanel])

  if (item.kind === 'timeoff') {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <H ref={heading} tabIndex={-1} className="text-base font-medium text-fg outline-none">
            Time off
          </H>
          {onClose && <CloseButton onClick={onClose} />}
        </div>
        <p className="text-sm tabular-nums text-muted">{`${dayText(item.day, true)} · ${item.timeText}`}</p>
        {item.reason && <p className="text-sm text-fg">{item.reason}</p>}
        <Link href="/dashboard/scheduling" className="inline-flex min-h-11 items-center text-sm text-accent hover:opacity-80">
          Change it in availability
        </Link>
      </div>
    )
  }

  const started = item.day < now.day || (item.day === now.day && item.startMin <= now.minutes)
  const word = STATUS_WORD[item.status] ?? 'Confirmed'
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <H ref={heading} tabIndex={-1} className="truncate text-base font-medium text-fg outline-none">
            <Link href={`/dashboard/clients/${item.clientId}`} className="inline-flex min-h-11 max-w-full items-center hover:underline">
              {item.clientName}
            </Link>
          </H>
          {/* Under a day's own heading the day would only repeat itself. */}
          <p className="text-sm tabular-nums text-muted">{level === 3 ? item.timeText : `${dayText(item.day, true)} · ${item.timeText}`}</p>
        </div>
        {onClose && <CloseButton onClick={onClose} />}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={cn('rounded-full border px-2 py-0.5 font-medium', blockTone(item))}>{word}</span>
        {item.locationName && <span className="text-muted">{item.locationName}</span>}
        {item.weekly && (
          <span className="inline-flex items-center gap-1 text-accent">
            <ArrowPathIcon className="h-3.5 w-3.5" aria-hidden />
            Weekly
          </span>
        )}
      </div>

      {item.status === 'requested' && (
        <div className="flex flex-wrap items-center gap-2">
          <TransitionButton action={approveBooking} bookingId={item.id} label="Approve" tone="primary" />
          <DeclineChoice bookingId={item.id} />
        </div>
      )}
      {item.status === 'confirmed' && (
        <div className="flex flex-wrap items-center gap-2">
          {started && <TransitionButton action={completeBooking} bookingId={item.id} label="Complete" tone="primary" />}
          {started && (
            <TransitionButton
              action={markNoShow}
              bookingId={item.id}
              label="No-show"
              tone="danger"
              confirm={{
                title: 'Mark as a no-show?',
                message: 'The client keeps the charge — the credit is not returned.',
                confirmLabel: 'Mark no-show',
              }}
            />
          )}
          {/* O24 (his call, 2026-11-07): a session that was booked but didn't happen comes out, so
              the credit isn't used. cancel_booking already returns the credit on any staff cancel,
              started or not; only this button was missing once the start time had passed. */}
          {started && (
            <TransitionButton
              action={cancelBooking}
              bookingId={item.id}
              label="Didn't happen"
              confirm={{
                title: 'Take this session out?',
                message: `For a session that didn't happen: ${item.clientName.split(' ')[0]} gets the credit back and is told. If they didn't turn up, mark a no-show instead, which keeps the credit.`,
                confirmLabel: 'Take it out',
              }}
            />
          )}
          {/* O24 c: to another time, before or after it starts — same session, same credit. */}
          <button
            type="button"
            aria-expanded={moving}
            onClick={() => setMoving((m) => !m)}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted transition-[transform,border-color,color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98]"
          >
            Move
          </button>
          {!started && (
            <TransitionButton
              action={cancelBooking}
              bookingId={item.id}
              label="Cancel"
              confirm={{
                title: 'Cancel this session?',
                message: item.weekly
                  ? 'Just this week: the credit returns to the client and the time reopens. The other weeks stay booked.'
                  : 'The credit returns to the client and the time reopens.',
                confirmLabel: 'Cancel session',
              }}
            />
          )}
        </div>
      )}
      {item.status === 'confirmed' && moving && (
        <MoveForm key={`${item.id}-${item.startMin}`} bookingId={item.id} day={item.day} startMin={item.startMin} endMin={item.endMin} />
      )}
    </div>
  )
}

function DayAgenda({
  day,
  items,
  now,
  isPast,
  isToday,
  booking,
  bookStartsAt,
  onBook,
  onCloseBook,
  logging,
  logStartsAt,
  onLog,
  clients,
  locations,
}: {
  day: string
  items: Placed[]
  now: { day: string; minutes: number }
  isPast: boolean
  isToday: boolean
  booking: boolean
  bookStartsAt?: string
  onBook: () => void
  onCloseBook: () => void
  logging: boolean
  logStartsAt?: string
  onLog: () => void
  clients: { id: string; name: string; balance: number }[]
  locations: { id: string; name: string }[]
}) {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin)
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <h2 className="flex items-center gap-2 text-base font-medium text-fg">
        <CalendarDaysIcon className="h-5 w-5 text-muted" aria-hidden />
        {dayText(day, true)}
      </h2>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted">{isPast ? 'Nothing was booked.' : 'Nothing booked yet.'}</p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((p) => (
            <li key={p.id} className="rounded-lg border border-border bg-elevated px-3 py-3">
              <ItemPanel item={p} now={now} level={3} />
            </li>
          ))}
        </ul>
      )}
      {booking && !isPast ? (
        <BookPanel key={bookStartsAt ?? 'none'} startsAt={bookStartsAt} clients={clients} locations={locations} onClose={onCloseBook} />
      ) : logging && (isPast || isToday) ? (
        <LogPanel key={logStartsAt ?? 'none'} startsAt={logStartsAt} now={now} clients={clients} locations={locations} onClose={onCloseBook} />
      ) : (
        <div className="space-y-2">
          {!isPast && <BookButton onClick={onBook} />}
          {/* A day gone by, or earlier today: a session that happened but was never booked (O24 b). */}
          {(isPast || isToday) && (
            <button
              type="button"
              onClick={onLog}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg border border-border px-4 text-sm font-medium text-muted transition-[transform,border-color,color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98]"
            >
              Log a past session
            </button>
          )}
        </div>
      )}
    </section>
  )
}
