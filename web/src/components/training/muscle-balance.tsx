import type { MuscleLoad } from '@/lib/training-load'
import { muscleLabel } from '@/lib/muscles'

// Sets per muscle group. The programming-audit view: workout-by-workout, nobody notices
// that hamstrings have had six sets while quads have had forty — over a month it is obvious,
// and it is exactly the kind of thing a coach wants flagged before a client's knees do it.
export function MuscleBalance({
  load,
  totalSets,
  windowLabel,
  emptyMessage = 'No sets logged in this window yet.',
}: {
  load: MuscleLoad[]
  totalSets: number
  windowLabel: string
  emptyMessage?: string
}) {
  if (load.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-subtle">
        {emptyMessage}
      </p>
    )
  }

  const max = load[0].sets
  // A tidy number for the set count: 12 stays 12, 12.5 stays 12.5.
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm text-fg">Training balance</h3>
        <p className="text-xs tabular-nums text-subtle">
          {windowLabel} · {totalSets} set{totalSets === 1 ? '' : 's'}
        </p>
      </header>

      <ul className="space-y-1.5">
        {load.map((row) => (
          <li key={row.muscle} className="flex items-center gap-2">
            <span className="w-24 shrink-0 truncate text-xs text-muted">
              {muscleLabel(row.muscle)}
            </span>
            <span className="h-4 min-w-0 flex-1 overflow-hidden rounded-sm bg-elevated">
              <span
                className="block h-full rounded-sm bg-brand"
                style={{ width: `${Math.max(2, (row.sets / max) * 100)}%` }}
              />
            </span>
            <span className="w-9 shrink-0 text-right text-xs tabular-nums text-fg">
              {fmt(row.sets)}
            </span>
          </li>
        ))}
      </ul>

      <p className="mt-3 text-[11px] leading-relaxed text-subtle">
        Working sets only — warm-ups don&rsquo;t count. A set counts once for each muscle the
        exercise mainly trains and a half for each one it assists.
      </p>
    </div>
  )
}
