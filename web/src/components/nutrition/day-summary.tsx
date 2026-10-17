import { remaining, type Totals } from '@/lib/nutrition'
import { cn } from '@/lib/utils'

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')
const g = (n: number) => `${Math.abs(Math.round(n * 10) / 10)} g`

/**
 * A day against its targets: calories left as the headline, then a bar for each. Over a target
 * says "over" in words as well as in colour. With no targets yet it shows the day's totals and
 * says whose move it is.
 */
export function DaySummary({
  target,
  eaten,
  noTargetText = "Your trainer hasn't set your targets yet. Here's the day so far.",
}: {
  target: Totals | null
  eaten: Totals
  noTargetText?: string
}) {
  if (!target) {
    return (
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <p className="text-sm text-muted">{noTargetText}</p>
        <dl className="grid grid-cols-4 gap-2 text-center">
          {(
            [
              ['Calories', fmt(eaten.calories)],
              ['Protein', g(eaten.protein)],
              ['Carbs', g(eaten.carbs)],
              ['Fat', g(eaten.fat)],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="rounded-lg bg-elevated px-2 py-2">
              <dt className="text-xs text-subtle">{label}</dt>
              <dd className="mt-0.5 text-sm font-medium tabular-nums text-fg">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    )
  }

  const left = remaining(target, eaten)
  const over = left.calories < 0
  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className={cn('text-3xl font-medium tabular-nums', over ? 'text-warning' : 'text-fg')}>
          {fmt(Math.abs(left.calories))}
        </span>{' '}
        <span className="text-sm text-muted">
          {over ? `calories over ${fmt(target.calories)}` : `calories left of ${fmt(target.calories)}`}
        </span>
      </p>
      <div className="space-y-3">
        <Bar label="Calories" eaten={eaten.calories} target={target.calories} note={`${fmt(eaten.calories)} eaten`} />
        <Bar label="Protein" eaten={eaten.protein} target={target.protein} note={leftNote(left.protein)} />
        <Bar label="Carbs" eaten={eaten.carbs} target={target.carbs} note={leftNote(left.carbs)} />
        <Bar label="Fat" eaten={eaten.fat} target={target.fat} note={leftNote(left.fat)} />
      </div>
    </div>
  )
}

const leftNote = (n: number) => (n < 0 ? `${g(n)} over` : `${g(n)} left`)

function Bar({ label, eaten, target, note }: { label: string; eaten: number; target: number; note: string }) {
  const share = target > 0 ? Math.min(eaten / target, 1) : 0
  const over = target > 0 && eaten > target
  return (
    <div className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <span
        role="progressbar"
        aria-label={`${label}: ${note}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(target)}
        aria-valuenow={Math.round(Math.min(eaten, target))}
        className="h-2 overflow-hidden rounded-full bg-elevated"
      >
        <span
          className={cn('block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none', over ? 'bg-warning' : 'bg-brand')}
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </span>
      <span className={cn('whitespace-nowrap text-xs tabular-nums', over ? 'text-warning' : 'text-fg')}>{note}</span>
    </div>
  )
}
