import Link from 'next/link'
import { ChevronRightIcon } from '@heroicons/react/24/outline'
import { weekSummary, type DayTotals, type Totals } from '@/lib/nutrition'
import { logStatus, statusText, type LogStatus, type RosterEntry } from '@/lib/nutrition-roster'
import { cn } from '@/lib/utils'

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')
const g = (n: number) => `${Math.round(n)} g`

/**
 * The trainer's Nutrition tab (O18): every client who tracks, one row each, in the order
 * `sortRoster` gives — whoever needs a nudge first. Read only: the log is the client's own, so
 * each row opens that client's Nutrition section, where his targets for them are set.
 */
export function NutritionRoster({ rows, today }: { rows: RosterEntry[]; today: string }) {
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.clientId}>
          <RosterRow row={r} status={logStatus(r.lastLoggedOn, today)} />
        </li>
      ))}
    </ul>
  )
}

function RosterRow({ row, status }: { row: RosterEntry; status: LogStatus }) {
  const todayDay = row.week[row.week.length - 1]
  const s = weekSummary(row.week, row.goal)
  return (
    <Link
      href={`/dashboard/clients/${row.clientId}#nutrition`}
      className="group block cursor-pointer rounded-2xl border border-border bg-card p-4 transition-[border-color,transform] duration-150 hover:border-border-strong active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="font-medium text-fg">{row.name}</span>
        <span className="flex flex-wrap items-center gap-2">
          {!row.goal && <Chip tone="accent">No targets</Chip>}
          <Chip tone={status.kind === 'lapsed' ? 'warning' : status.kind === 'logging' && status.daysSince === 0 ? 'brand' : 'muted'}>
            {statusText(status)}
          </Chip>
          <ChevronRightIcon className="h-4 w-4 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      </div>

      {/* Only when there is something today: the status already says when there is not. */}
      {todayDay.entries > 0 && <p className="mt-2 text-sm tabular-nums text-muted">{todayText(todayDay, row.goal)}</p>}

      <div className="mt-3 flex items-end gap-3">
        <MiniWeek week={row.week} target={row.goal} />
        <p className="text-xs tabular-nums text-subtle">
          {s.daysLogged === 0
            ? 'Nothing logged in the last 7 days'
            : `Logged ${s.daysLogged} of 7 days${
                row.goal
                  ? ` · calories on target ${s.onCalories} of ${s.daysLogged} · protein reached ${s.onProtein} of ${s.daysLogged}`
                  : ''
              }`}
        </p>
      </div>
    </Link>
  )
}

/** "Today 1,450 of 2,100 calories · 120 g of 160 g protein", or the totals alone without targets. */
function todayText(day: DayTotals, goal: Totals | null): string {
  const t = day.totals
  return goal
    ? `Today ${fmt(t.calories)} of ${fmt(goal.calories)} calories · ${g(t.protein)} of ${g(goal.protein)} protein`
    : `Today ${fmt(t.calories)} calories · ${g(t.protein)} protein`
}

/** The week at a glance: a bar a day against the calorie target. The sentence beside it says it in words. */
function MiniWeek({ week, target }: { week: DayTotals[]; target: Totals | null }) {
  return (
    <span className="flex h-7 shrink-0 items-end gap-1" aria-hidden>
      {week.map((d) => {
        const share = !d.entries ? 0 : target && target.calories > 0 ? Math.min(d.totals.calories / target.calories, 1) : 1
        const over = !!target && d.totals.calories > 1.1 * target.calories
        return (
          <span key={d.day} className="flex h-full w-1.5 items-end overflow-hidden rounded-sm bg-elevated">
            <span
              className={cn('block w-full rounded-sm', over ? 'bg-warning' : 'bg-brand')}
              style={{ height: d.entries ? `${Math.max(12, Math.round(share * 100))}%` : 0 }}
            />
          </span>
        )
      })}
    </span>
  )
}

function Chip({ tone, children }: { tone: 'warning' | 'brand' | 'accent' | 'muted'; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-xs',
        tone === 'warning' && 'border-warning/40 bg-warning/10 text-warning',
        tone === 'brand' && 'border-brand/40 bg-brand/10 text-brand',
        tone === 'accent' && 'border-accent/40 bg-accent/10 text-accent',
        tone === 'muted' && 'border-border text-muted',
      )}
    >
      {children}
    </span>
  )
}
