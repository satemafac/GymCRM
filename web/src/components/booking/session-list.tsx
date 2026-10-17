import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { TransitionButton } from '@/components/booking/transition-button'
import { completeBooking, markNoShow, cancelBooking } from '@/app/actions/booking'
import { formatDateTime } from '@/lib/utils'
import type { BookingRow } from '@/lib/scheduling-data'

/** When and where a session is — and, for one week of a weekly series, a quiet mark saying so. */
export function SessionWhen({ row }: { row: BookingRow }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-fg">
      <span>
        {formatDateTime(row.starts_at)}
        {row.locationName ? <span className="text-muted">{` · ${row.locationName}`}</span> : null}
      </span>
      {row.series_id && (
        <span className="inline-flex items-center gap-1 text-xs text-accent">
          <ArrowPathIcon className="h-3.5 w-3.5" aria-hidden />
          Weekly
        </span>
      )}
    </span>
  )
}

/**
 * The trainer's confirmed sessions, each with Complete / No-show / Cancel. Today lists every
 * client's next two weeks; a client's page lists all of theirs, without repeating their name.
 */
export function TrainerSessionList({ rows, showClient = true }: { rows: BookingRow[]; showClient?: boolean }) {
  return (
    <ul className="mt-4 space-y-3">
      {rows.map((b) => (
        <li
          key={b.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3"
        >
          <div className="flex flex-col gap-1">
            {showClient && <span className="text-sm font-medium text-fg">{b.clientName ?? 'Client'}</span>}
            <SessionWhen row={b} />
          </div>
          <div className="flex items-center gap-2">
            <TransitionButton action={completeBooking} bookingId={b.id} label="Complete" tone="primary" />
            <TransitionButton
              action={markNoShow}
              bookingId={b.id}
              label="No-show"
              tone="danger"
              confirm={{
                title: 'Mark as a no-show?',
                message: 'The client keeps the charge — the credit is not returned.',
                confirmLabel: 'Mark no-show',
              }}
            />
            <TransitionButton
              action={cancelBooking}
              bookingId={b.id}
              label="Cancel"
              confirm={{
                title: 'Cancel this session?',
                message: b.series_id
                  ? 'Just this week: the credit returns to the client and the time reopens. The other weeks stay booked.'
                  : 'The credit returns to the client and the time reopens.',
                confirmLabel: 'Cancel session',
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}
