'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { ArrowPathIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import { nudgeRenewal, type ActionState } from '@/app/actions/renewal'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { MiniSubmit } from '@/components/ui/form'
import type { RadarRow } from '@/lib/renewal-data'
import { cn, STUDIO_TIME_ZONE } from '@/lib/utils'

// The renewal radar: who is about to run out, and one tap to tell them.
//
// This exists so churn-prevention stops depending on the trainer remembering. A client
// quietly reaching zero is invisible until they stop booking, by which point the
// conversation is a win-back rather than a top-up.

// "YYYY-MM-DD" on the studio's calendar. Local to this file rather than imported from
// training-load, which is a server module.
const dayOf = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: STUDIO_TIME_ZONE }).format(new Date(iso))

// Whole CALENDAR days in the studio's timezone, measured against a clock read once on the
// server and passed down.
//
// Two bugs in one line before this. Reading Date.now() during render is impure under the
// React compiler and disagrees with the server's HTML across a day boundary (React #418 —
// already chased twice in this codebase). And 24-hour blocks are not days: a nudge sent at
// 11pm still read "today" at 10am the next morning, which is exactly when the trainer is
// deciding whether to chase again.
function relativeDays(iso: string, nowIso: string): string {
  const days = Math.round((Date.parse(dayOf(nowIso)) - Date.parse(dayOf(iso))) / 86400_000)
  if (days <= 0) return 'today'
  return days === 1 ? 'yesterday' : `${days}d ago`
}

function NudgeButton({ row }: { row: RadarRow }) {
  const [state, action] = useActionState<ActionState, FormData>(nudgeRenewal, undefined)
  useActionRefresh(state)

  // Already chased this week: still allowed (a second nudge is sometimes right), but the
  // default reads as done so nobody pesters a client twice by accident.
  const recentlyNudged = !!row.lastNudgedAt

  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="clientId" value={row.clientId} />
      <MiniSubmit
        className={cn(
          recentlyNudged
            ? 'border border-border text-muted hover:text-fg'
            : 'bg-brand text-brand-foreground hover:opacity-90',
        )}
      >
        {recentlyNudged ? 'Remind again' : 'Remind'}
      </MiniSubmit>
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  )
}

export function RenewalRadar({ rows, nowIso }: { rows: RadarRow[]; nowIso: string }) {
  if (rows.length === 0) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="text-sm text-fg">Running low</h2>
        <p className="mt-2 text-sm text-subtle">
          Nobody is running out of sessions. This fills in as balances drop.
        </p>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm text-fg">Running low</h2>
        <p className="text-xs text-subtle">
          {rows.length} client{rows.length === 1 ? '' : 's'} worth a nudge
        </p>
      </header>

      <ul className="space-y-2">
        {rows.map((row) => (
          <li
            key={row.clientId}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-border bg-elevated px-3 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <Link
                href={`/dashboard/clients/${row.clientId}`}
                className="block truncate text-sm text-fg underline decoration-border underline-offset-4 transition-colors hover:decoration-brand"
              >
                {row.name}
              </Link>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                <span
                  className={cn(
                    'tabular-nums',
                    row.reason === 'payment_problem' ? 'text-danger' : 'text-muted',
                  )}
                >
                  {row.reason === 'payment_problem' && (
                    <ExclamationTriangleIcon className="mr-1 inline h-3 w-3" aria-hidden />
                  )}
                  {row.detail}
                </span>
                {/* An active subscription tops itself up, so this is a watch item rather
                    than a chase — say so instead of ranking it beside a real problem. */}
                {row.autoRenews && row.reason !== 'payment_problem' && (
                  <span className="inline-flex items-center gap-1 text-subtle">
                    <ArrowPathIcon className="h-3 w-3" aria-hidden />
                    auto-renews
                  </span>
                )}
                {row.lastNudgedAt && (
                  <span className="text-subtle">
                    reminded {relativeDays(row.lastNudgedAt, nowIso)}
                  </span>
                )}
              </p>
            </div>
            <NudgeButton row={row} />
          </li>
        ))}
      </ul>
    </section>
  )
}
