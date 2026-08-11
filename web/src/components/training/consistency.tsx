import type { Consistency } from '@/lib/training-load'

// Twelve weeks of training days. A calendar is the one view where a quietly disappearing
// fortnight is impossible to miss — which is the whole point of showing it to both sides.

function weekdayOf(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = Sunday
}

function monthLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short' })
}

function longDate(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

/** Four steps is enough to read density without pretending the numbers are precise. */
function toneFor(sets: number): string {
  if (sets === 0) return 'bg-elevated'
  if (sets <= 4) return 'bg-brand/30'
  if (sets <= 9) return 'bg-brand/60'
  return 'bg-brand'
}

export function ConsistencyCard({
  consistency,
  title = 'Consistency',
}: {
  consistency: Consistency
  title?: string
}) {
  const { days, currentStreak, longestStreak, daysTrained, windowDays } = consistency

  // Pad the front so every column is a full Sun–Sat week and the rows line up.
  const lead = weekdayOf(days[0]?.day ?? '2026-01-01')
  const cells: (typeof days)[number][] = [
    ...Array.from({ length: lead }, () => ({ day: '', sets: -1, minutes: null })),
    ...days,
  ]
  const weeks: (typeof cells)[] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))

  // One label per month, on the week where that month first appears.
  const seen = new Set<string>()
  const headers = weeks.map((week) => {
    const first = week.find((c) => c.sets >= 0)
    if (!first) return ''
    const key = first.day.slice(0, 7)
    if (seen.has(key)) return ''
    seen.add(key)
    return monthLabel(first.day)
  })

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm text-fg">{title}</h3>
        <p className="text-xs tabular-nums text-subtle">
          {daysTrained} of the last {windowDays} days
        </p>
      </header>

      <div className="flex gap-3">
        <dl className="shrink-0 space-y-2">
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-subtle">Streak</dt>
            <dd className="text-lg font-medium tabular-nums text-fg">
              {currentStreak}
              <span className="ml-1 text-xs font-normal text-muted">
                day{currentStreak === 1 ? '' : 's'}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-subtle">Best</dt>
            <dd className="text-lg font-medium tabular-nums text-fg">
              {longestStreak}
              <span className="ml-1 text-xs font-normal text-muted">
                day{longestStreak === 1 ? '' : 's'}
              </span>
            </dd>
          </div>
        </dl>

        <div className="min-w-0 flex-1 overflow-x-auto">
          <div className="flex w-max gap-1">
            {weeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-1">
                <span className="h-3 text-[9px] leading-3 text-subtle">{headers[wi]}</span>
                {week.map((cell, di) =>
                  cell.sets < 0 ? (
                    <span key={di} className="h-3 w-3" />
                  ) : (
                    <span
                      key={di}
                      className={`h-3 w-3 rounded-[3px] ${toneFor(cell.sets)}`}
                      title={
                        cell.sets === 0
                          ? longDate(cell.day)
                          : `${longDate(cell.day)} — ${cell.sets} set${cell.sets === 1 ? '' : 's'}${
                              cell.minutes ? ` · ${cell.minutes} min` : ''
                            }`
                      }
                    />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-subtle">
        <span>Less</span>
        {['bg-elevated', 'bg-brand/30', 'bg-brand/60', 'bg-brand'].map((c) => (
          <span key={c} className={`h-3 w-3 rounded-[3px] ${c}`} aria-hidden />
        ))}
        <span>More</span>
      </div>
    </div>
  )
}
