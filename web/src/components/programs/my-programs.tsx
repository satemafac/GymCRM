import Link from 'next/link'
import { ArrowRightIcon } from '@heroicons/react/24/outline'
import { formatDateTime, cn } from '@/lib/utils'
import type { PurchasedProgram } from '@/lib/program-data'

// What a buyer gets for their money, inside the app.
//
// Each workout is a link into the ordinary Phase 2 player — prescriptions, actuals logging,
// rest timer, PRs — because a purchased programme is coached training that nobody had to
// assign by hand. Before this the card was a paragraph with nothing to click, which is exactly
// how it read to the first real customer.

const STATUS_LABEL: Record<string, string> = {
  assigned: 'Not started',
  in_progress: 'In progress',
  completed: 'Done',
}

export function MyPrograms({ programs }: { programs: PurchasedProgram[] }) {
  if (programs.length === 0) return null

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-medium text-fg">My programs</h2>
      <p className="mt-1 text-sm text-muted">
        {programs.length === 1 ? 'The programme you bought.' : 'The programmes you bought.'} Yours
        to keep.
      </p>

      <ul className="mt-4 space-y-3">
        {programs.map((p) => {
          const done = p.workouts.filter((w) => w.status === 'completed').length
          return (
            <li key={p.purchaseId} className="rounded-lg border border-border bg-elevated p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-medium text-fg">{p.title}</h3>
                {p.workouts.length > 0 && (
                  <span className="text-xs tabular-nums text-muted">
                    {done} of {p.workouts.length} done
                  </span>
                )}
              </div>
              {p.summary && <p className="mt-1 text-sm text-muted">{p.summary}</p>}
              {p.description && (
                <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-fg">
                  {p.description}
                </div>
              )}

              {p.workouts.length > 0 ? (
                <ul className="mt-4 space-y-2">
                  {p.workouts.map((w) => (
                    <li key={w.id}>
                      <Link
                        href={`/dashboard/workouts/${w.id}`}
                        className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:border-brand"
                      >
                        <span className="min-w-0 flex-1 truncate text-sm text-fg">{w.title}</span>
                        <span
                          className={cn(
                            'shrink-0 text-xs',
                            w.status === 'completed' ? 'text-brand' : 'text-subtle',
                          )}
                        >
                          {STATUS_LABEL[w.status] ?? w.status}
                        </span>
                        <ArrowRightIcon className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                // Says what is true rather than pretending the purchase is incomplete: some
                // programmes are a written plan, and older purchases predate their contents.
                <p className="mt-3 text-xs text-subtle">
                  No workouts came with this one — the plan above is what you bought.
                </p>
              )}

              <p className="mt-3 text-xs tabular-nums text-subtle">
                Bought {formatDateTime(p.purchasedAt)}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
