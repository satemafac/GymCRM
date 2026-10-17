import Link from 'next/link'
import { weekSummary, type DayTotals, type Totals } from '@/lib/nutrition'
import { weekdayOf } from '@/lib/program-calendar'
import { cn } from '@/lib/utils'

/**
 * The last seven days, each against the calorie target, and what they add up to. The client's
 * days link to that day's log; the trainer reads the same strip on the client's page.
 */
export function WeekStrip({
  week,
  target,
  selected,
  hrefFor,
}: {
  week: DayTotals[]
  target: Totals | null
  /** The day on screen, outlined. */
  selected?: string
  /** Where a day goes when tapped — omitted for the trainer's read-only strip. */
  hrefFor?: (day: string) => string
}) {
  const s = weekSummary(week, target)
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <h2 className="text-base font-medium text-fg">Last 7 days</h2>
      <ol className="grid grid-cols-7 gap-1.5">
        {week.map((d) => {
          const share = target && target.calories > 0 ? Math.min(d.totals.calories / target.calories, 1) : 0
          const over = !!target && d.totals.calories > 1.1 * target.calories
          const body = (
            <>
              <span className="text-[11px] uppercase tracking-wide text-subtle">{weekdayOf(d.day)}</span>
              <span className="text-xs tabular-nums text-muted">{Number(d.day.slice(8))}</span>
              <span className="mt-1 flex h-12 w-full items-end overflow-hidden rounded bg-elevated" aria-hidden>
                <span
                  className={cn('block w-full rounded', over ? 'bg-warning' : 'bg-brand')}
                  style={{ height: `${Math.round((target ? share : d.entries ? 1 : 0) * 100)}%` }}
                />
              </span>
              <span className="mt-1 text-[11px] tabular-nums text-fg">
                {d.entries ? d.totals.calories.toLocaleString('en-US') : '—'}
              </span>
            </>
          )
          const cls = cn(
            'flex flex-col items-center rounded-lg px-1 py-1.5',
            selected === d.day && 'ring-1 ring-brand',
          )
          const label = d.entries
            ? `${weekdayOf(d.day)} ${Number(d.day.slice(8))}: ${d.totals.calories} calories`
            : `${weekdayOf(d.day)} ${Number(d.day.slice(8))}: nothing logged`
          return (
            <li key={d.day}>
              {hrefFor ? (
                <Link href={hrefFor(d.day)} aria-label={label} className={cn(cls, 'min-h-11 transition-colors hover:bg-elevated')}>
                  {body}
                </Link>
              ) : (
                <div aria-label={label} className={cls}>
                  {body}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <p className="text-sm text-muted">
        {s.daysLogged === 0
          ? 'Nothing logged this week.'
          : `Logged ${s.daysLogged} of ${s.days} days · average ${s.avgCalories?.toLocaleString('en-US')} calories and ${s.avgProtein} g protein on those days.`}
      </p>
      {target && s.daysLogged > 0 && (
        <p className="text-xs tabular-nums text-subtle">
          {`Calories within 10% of target on ${s.onCalories} of ${s.daysLogged} · protein reached on ${s.onProtein} of ${s.daysLogged}.`}
        </p>
      )}
    </section>
  )
}
