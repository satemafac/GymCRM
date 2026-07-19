'use client'

import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

const buildKey = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

// Month calendar for picking a date. `availableDates` are 'YYYY-MM-DD' keys that have
// open slots; only those days are clickable. Navigates months (no past). Tz-agnostic —
// the caller derives date keys in the location's timezone.
export function MonthCalendar({
  availableDates,
  selected,
  onSelect,
}: {
  availableDates: Set<string>
  selected: string | null
  onSelect: (dateKey: string) => void
}) {
  const [view, setView] = useState<Date>(() => {
    const seed = selected ?? [...availableDates].sort()[0]
    if (seed) {
      const [y, m] = seed.split('-').map(Number)
      return new Date(y, m - 1, 1)
    }
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })

  const year = view.getFullYear()
  const month = view.getMonth()
  const now = new Date()
  const prevDisabled = year * 12 + month <= now.getFullYear() * 12 + now.getMonth()

  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const chevron =
    'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border px-2 py-1 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:text-muted'
  const base =
    'flex h-11 items-center justify-center rounded-lg text-sm tabular-nums transition-[transform,color,background-color,border-color] duration-150'
  const avail = 'border border-border bg-elevated text-fg hover:border-border-strong active:scale-[0.95]'
  const sel = 'border border-brand bg-brand/15 text-fg active:scale-[0.95]'

  const cells: ReactNode[] = []
  for (let i = 0; i < firstWeekday; i++) cells.push(<div key={`e${i}`} />)
  for (let d = 1; d <= daysInMonth; d++) {
    const key = buildKey(year, month, d)
    cells.push(
      availableDates.has(key) ? (
        <button
          key={key}
          type="button"
          onClick={() => onSelect(key)}
          className={cn(base, key === selected ? sel : avail)}
        >
          {d}
        </button>
      ) : (
        <div key={key} className={cn(base, 'text-subtle/40')}>
          {d}
        </div>
      ),
    )
  }

  return (
    <div className="select-none">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          className={chevron}
          onClick={() => setView((v) => new Date(v.getFullYear(), v.getMonth() - 1, 1))}
          disabled={prevDisabled}
          aria-label="Previous month"
        >
          ‹
        </button>
        <span className="text-sm font-medium tabular-nums text-fg">
          {new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(view)}
        </span>
        <button
          type="button"
          className={chevron}
          onClick={() => setView((v) => new Date(v.getFullYear(), v.getMonth() + 1, 1))}
          aria-label="Next month"
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((d, i) => (
          <div key={i} className="py-1 text-center text-xs text-subtle">
            {d}
          </div>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">{cells}</div>
    </div>
  )
}
