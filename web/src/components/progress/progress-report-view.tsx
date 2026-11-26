import { ArrowTrendingUpIcon } from '@heroicons/react/24/outline'
import { cn } from '@/lib/utils'
import { liftSummary, measureText, workoutsText, type ReportData } from '@/lib/progress-report'

/**
 * A progress report (O31): what they did, how much stronger they got, and what their check-ins
 * measured — for one client and one period. The same view for the trainer (before and after
 * sending) and for the client opening what was sent to them. "In addition to measurements, I would
 * like to show strength increases … a 135 lb bench press to 200 lbs over 4 months."
 */
export function ProgressReportView({
  data,
  clientName,
  periodText,
  note,
}: {
  data: ReportData
  clientName: string
  periodText: string
  note?: string | null
}) {
  const lifts = data.lifts.map(liftSummary).filter((l): l is NonNullable<ReturnType<typeof liftSummary>> => !!l)
  return (
    <article className="space-y-4">
      <header className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <p className="text-xs font-medium uppercase tracking-wide text-accent">Progress report</p>
        <h2 className="mt-1 font-display text-2xl font-semibold text-fg">{clientName}</h2>
        <p className="mt-0.5 text-sm text-muted">{periodText}</p>
      </header>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h3 className="text-sm font-medium uppercase tracking-wide text-muted">Consistency</h3>
        <p className="mt-2 text-lg tabular-nums text-fg">{workoutsText(data.workouts)}</p>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h3 className="text-sm font-medium uppercase tracking-wide text-muted">Strength</h3>
        {lifts.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No weighted lifts logged in this period.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {lifts.map((l) => (
              <li key={l.name} className="rounded-xl border border-border bg-elevated px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="min-w-0 break-words font-medium text-fg">{l.name}</span>
                  <span className={cn('inline-flex items-center gap-1 text-sm font-semibold tabular-nums', l.up ? 'text-brand' : 'text-muted')}>
                    {l.up && <ArrowTrendingUpIcon className="h-4 w-4" aria-hidden />}
                    {l.change}
                  </span>
                </div>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-fg">
                  {`${l.startLb} → ${l.endLb} lb`}
                </p>
                <p className="mt-1 break-words text-xs tabular-nums text-muted">{l.climb}</p>
                <p className="mt-0.5 text-xs tabular-nums text-subtle">{l.estimated}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h3 className="text-sm font-medium uppercase tracking-wide text-muted">Measurements</h3>
        {data.measures.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No check-in numbers in this period.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {data.measures.map((m) => (
              <li key={m.prompt} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
                <span className="min-w-0 break-words text-sm text-muted">{m.prompt}</span>
                <span className="text-sm font-medium tabular-nums text-fg">{measureText(m)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {note && (
        <section className="rounded-2xl border border-brand/30 bg-card p-4 sm:p-6">
          <h3 className="text-sm font-medium uppercase tracking-wide text-muted">From your coach</h3>
          <p className="mt-2 whitespace-pre-line text-sm text-fg">{note}</p>
        </section>
      )}
    </article>
  )
}
