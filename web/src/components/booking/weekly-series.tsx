'use client'

import { useActionState, useState } from 'react'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { stopBookingSeries, type ActionState } from '@/app/actions/booking'
import { MiniSubmit } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useConfirmSubmit } from '@/lib/use-confirm-submit'
import { describeSlot } from '@/lib/weekly-series'
import { formatDateTime } from '@/lib/utils'
import type { SeriesRow } from '@/lib/scheduling-data'

/**
 * A client's weekly sessions (O5), each with Stop. One action state for the list rather than
 * one per card: a stopped series leaves the list, and its "Stopped. 5 sessions cancelled"
 * would leave with it.
 */
export function WeeklySeriesList({ series }: { series: SeriesRow[] }) {
  const [state, act] = useActionState<ActionState, FormData>(stopBookingSeries, undefined)
  useActionRefresh(state)
  // Which series were listed when that result came in. Once a series appears that was not,
  // the result is about something older — it once sat under a newly booked series reading
  // "Stopped. 3 upcoming sessions cancelled". (Recorded during render: React's pattern for
  // remembering a value from an earlier render, rather than an effect.)
  const [seen, setSeen] = useState<{ state: ActionState; ids: string[] } | null>(null)
  if (state && seen?.state !== state) setSeen({ state, ids: series.map((s) => s.id) })
  const current = !!seen && series.every((s) => seen.ids.includes(s.id))

  if (series.length === 0 && !(state && current)) return null
  return (
    <div className="space-y-2">
      {series.length > 0 && (
        <ul className="space-y-2">
          {series.map((s) => (
            <SeriesCard key={s.id} s={s} act={act} />
          ))}
        </ul>
      )}
      {current && state?.ok && (
        <p role="status" className="text-sm text-muted">
          {state.ok}
        </p>
      )}
      {current && state?.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </div>
  )
}

function SeriesCard({ s, act }: { s: SeriesRow; act: (fd: FormData) => void }) {
  const [formRef, gate] = useConfirmSubmit(true)
  const n = s.upcoming.length
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-medium text-fg">
          <ArrowPathIcon className="h-4 w-4 text-accent" aria-hidden />
          {`${describeSlot(s.firstOn, s.startsTime)} ET · ${s.minutes} min`}
        </p>
        <p className="mt-1 text-xs tabular-nums text-muted">
          {`${n} still to come · next ${formatDateTime(s.upcoming[0].startsAt)}`}
        </p>
        <p className="mt-0.5 text-xs text-subtle">
          {/* What was booked is already paid for, so the useful thing is where it ends — and,
              for "until their credits run out", that renewing is when to book more. */}
          {`Last one ${formatDateTime(s.upcoming[n - 1].startsAt)}${
            s.ends === 'credits' ? ', as far as their credits went' : ''
          }`}
        </p>
      </div>
      <form ref={formRef} action={act} onSubmit={gate.onSubmit}>
        <input type="hidden" name="seriesId" value={s.id} />
        <MiniSubmit className="border border-border font-normal text-muted hover:border-danger hover:text-danger">
          Stop
        </MiniSubmit>
        <ConfirmDialog
          open={gate.open}
          title="Stop these weekly sessions?"
          message={`The ${n} still to come ${n === 1 ? 'is' : 'are'} cancelled and ${
            n === 1 ? 'its credit goes' : 'their credits go'
          } back. Sessions that already happened stay as they are.`}
          confirmLabel="Stop weekly sessions"
          onConfirm={gate.confirm}
          onCancel={gate.cancel}
        />
      </form>
    </li>
  )
}
