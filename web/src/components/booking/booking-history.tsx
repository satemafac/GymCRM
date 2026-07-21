'use client'

import { useState } from 'react'
import { cn, STUDIO_TIME_ZONE } from '@/lib/utils'

type Booking = {
  id: string
  starts_at: string
  status: string
  locationName?: string | null
}

// All three pin the studio timezone. This is a client component, so anything time-derived
// must format identically on the server (Vercel UTC) and in the browser (Eastern), or React
// throws a hydration mismatch (#418) — grouping by an unpinned day boundary desyncs too.
const dayKey = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: STUDIO_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso))
const dateLabel = (iso: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: STUDIO_TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso))
const timeLabel = (iso: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: STUDIO_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === 'no_show'
      ? 'bg-danger/15 text-danger'
      : status === 'completed'
        ? 'bg-elevated text-subtle'
        : 'bg-elevated text-muted'
  return (
    <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', tone)}>
      {status.replace('_', ' ')}
    </span>
  )
}

// Past bookings grouped by day with a collapse toggle — the flat list gets cluttered fast.
export function BookingHistory({ bookings }: { bookings: Booking[] }) {
  const [expanded, setExpanded] = useState(false)
  if (bookings.length === 0) return null

  const groups: { key: string; label: string; items: Booking[] }[] = []
  for (const b of bookings) {
    const key = dayKey(b.starts_at)
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(b)
    else groups.push({ key, label: dateLabel(b.starts_at), items: [b] })
  }

  const multiLocation = new Set(bookings.map((b) => b.locationName).filter(Boolean)).size > 1
  const visible = expanded ? groups : groups.slice(0, 2)

  return (
    <div className="space-y-1">
      {visible.map((group) => (
        <div key={group.key}>
          <div className="mb-1 mt-4 flex items-baseline justify-between first:mt-0">
            <span className="text-sm font-medium text-fg">{group.label}</span>
            <span className="text-xs tabular-nums text-subtle">{group.items.length}</span>
          </div>
          {group.items.map((b) => (
            <div key={b.id} className="flex items-center justify-between gap-3 py-1.5">
              <span className="text-sm tabular-nums text-muted">
                {timeLabel(b.starts_at)}
                {multiLocation && b.locationName ? ` · ${b.locationName}` : ''}
              </span>
              <StatusBadge status={b.status} />
            </div>
          ))}
        </div>
      ))}
      {groups.length > 2 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-4 text-sm text-muted transition-colors hover:text-fg"
        >
          {expanded ? 'Show less' : `Show all (${bookings.length})`}
        </button>
      )}
    </div>
  )
}
