import Link from 'next/link'
import { ChevronRightIcon } from '@heroicons/react/24/outline'
import type { AssignmentRow } from '@/lib/coaching-data'

const STATUS_TONE: Record<string, string> = {
  assigned: 'bg-elevated text-muted',
  in_progress: 'bg-accent/15 text-accent',
  completed: 'bg-brand/15 text-brand',
  skipped: 'bg-elevated text-subtle',
}

const STATUS_LABEL: Record<string, string> = {
  assigned: 'To do',
  in_progress: 'Started',
  completed: 'Done',
  skipped: 'Skipped',
}

// A date-only string ("2026-07-19") parsed with `new Date()` is treated as UTC midnight,
// which renders as the previous day west of Greenwich. Splitting the parts avoids that.
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  if (!y || !m || !d) return day
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function AssignmentList({
  assignments,
  showClient,
}: {
  assignments: AssignmentRow[]
  showClient: boolean
}) {
  if (assignments.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
        {showClient
          ? 'Nothing assigned yet.'
          : 'No workouts yet — your trainer will assign them here.'}
      </p>
    )
  }

  return (
    <ul className="space-y-2">
      {assignments.map((a) => (
        <AssignmentRowLink
          key={a.id}
          id={a.id}
          title={a.title}
          status={a.status}
          detail={[
            a.scheduledOn ? formatDay(a.scheduledOn) : 'No date',
            showClient && a.clientName ? a.clientName : null,
            a.itemCount ? `${a.itemCount} ${a.itemCount === 1 ? 'exercise' : 'exercises'}` : null,
          ]}
        />
      ))}
    </ul>
  )
}

/**
 * One workout as a row: its name, a line of detail, and where it stands. Shared by the
 * recently-assigned list and the client calendar, so the two can never drift apart. `detail`
 * parts are joined with " · ", and empty ones dropped, in the text a screen reader reads too.
 */
export function AssignmentRowLink({
  id,
  title,
  status,
  detail,
}: {
  id: string
  title: string
  status: string
  detail: (string | null | false | undefined)[]
}) {
  return (
    <li>
      <Link
        href={`/dashboard/workouts/${id}`}
        className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-[transform,border-color] duration-150 ease-out hover:border-border-strong active:scale-[0.99]"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-fg">{title}</span>
          <span className="block text-xs tabular-nums text-muted">{detail.filter(Boolean).join(' · ')}</span>
        </span>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
            STATUS_TONE[status] ?? 'bg-elevated text-muted'
          }`}
        >
          {STATUS_LABEL[status] ?? status}
        </span>
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
      </Link>
    </li>
  )
}
