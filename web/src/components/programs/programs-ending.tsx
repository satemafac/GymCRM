import Link from 'next/link'
import { cn } from '@/lib/utils'
import { endingPhrase } from '@/lib/program-refresh'
import type { ProgramEndingRow } from '@/lib/client-calendar-data'

/**
 * Today's "Programs ending" (O26): whose current block runs out this week, or ran out with nothing
 * next. Shown only when there is someone on it. Each row opens the client's Training section,
 * where the next block is put on their calendar.
 */
export function ProgramsEnding({
  rows,
  today,
  names,
}: {
  rows: ProgramEndingRow[]
  today: string
  names: Map<string, string>
}) {
  if (rows.length === 0) return null
  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-medium text-fg">
        Programs ending
        <span className="ml-2 tabular-nums text-brand">{rows.length}</span>
      </h2>
      <p className="mt-1 text-sm text-muted">Their next block isn&rsquo;t on the calendar yet.</p>
      <ul className="mt-4 space-y-2">
        {rows.map((r) => {
          const e = endingPhrase(r.endsOn, today)
          return (
            <li key={r.clientProgramId}>
              {/* Two lines, wrapping rather than cut off: side by side, the end date took the row
                  and left "Delina…" and "O26 wa…" at phone width. */}
              <Link
                href={`/dashboard/clients/${r.clientId}#training`}
                className="block min-h-11 rounded-lg border border-border bg-elevated px-4 py-2 text-sm transition-[transform,border-color] duration-100 ease-out hover:border-border-strong active:scale-[0.99]"
              >
                <span className="block truncate text-fg">{names.get(r.clientId) ?? 'A client'}</span>
                <span className="mt-0.5 block break-words text-xs text-muted">
                  {r.title}
                  {' · '}
                  <span className={cn('tabular-nums', e.overdue ? 'text-danger' : 'text-warning')}>{e.phrase}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
