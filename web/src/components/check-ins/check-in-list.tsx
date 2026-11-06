import Link from 'next/link'
import { ChevronRightIcon } from '@heroicons/react/24/outline'
import type { CheckInRow } from '@/lib/check-in-data'

const TONE: Record<CheckInRow['status'], string> = {
  pending: 'bg-elevated text-muted',
  submitted: 'bg-accent/15 text-accent',
  reviewed: 'bg-brand/15 text-brand',
  missed: 'bg-danger/15 text-danger',
}

const LABEL: Record<CheckInRow['status'], string> = {
  pending: 'Due',
  submitted: 'Sent',
  reviewed: 'Replied',
  missed: 'Missed',
}

// A missed check-in the trainer cleared from Overdue (O23) is still history, so it stays listed —
// quietly, so it no longer reads as something to chase.
const badge = (c: CheckInRow) =>
  c.status === 'missed' && c.dismissedAt
    ? { tone: 'bg-elevated text-muted', label: 'Cleared' }
    : { tone: TONE[c.status], label: LABEL[c.status] }

// A date-only string parsed with new Date() is UTC midnight, which renders as the previous
// day west of Greenwich. Splitting the parts keeps "due Monday" saying Monday.
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  if (!y || !m || !d) return day
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function CheckInList({
  checkIns,
  showClient,
  emptyMessage,
}: {
  checkIns: CheckInRow[]
  showClient: boolean
  emptyMessage: string
}) {
  if (checkIns.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
        {emptyMessage}
      </p>
    )
  }

  return (
    <ul className="space-y-2">
      {checkIns.map((c) => (
        <li key={c.id}>
          <Link
            href={`/dashboard/check-ins/${c.id}`}
            className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-[transform,border-color] duration-150 ease-out hover:border-border-strong active:scale-[0.99]"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-fg">{c.title}</span>
              <span className="block text-xs tabular-nums text-muted">
                {formatDay(c.dueOn)}
                {showClient && c.clientName ? ` · ${c.clientName}` : ''}
                {c.replyCount > 0
                  ? ` · ${c.replyCount} ${c.replyCount === 1 ? 'message' : 'messages'}`
                  : ''}
              </span>
            </span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${badge(c).tone}`}
            >
              {badge(c).label}
            </span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}
