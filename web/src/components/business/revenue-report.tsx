import { formatMoney } from '@/lib/utils'
import type { ReportSummary } from '@/lib/report-data'

// Revenue and sessions by month.
//
// A server component — there is nothing to interact with, and the numbers should be in the
// HTML rather than assembled in the browser.
//
// The design decision worth stating: "sessions delivered" counts only bookings marked
// completed, and anything confirmed-but-past-and-unmarked is shown in its own column instead
// of being folded in. A report that silently counts unresolved bookings as delivered work
// tells the trainer they earned more than they did, which is the one direction this must
// never err in.

export function RevenueReport({ report }: { report: ReportSummary | null }) {
  // The report failed to load (lib/report-data.ts). Saying so beats a table of zeroes, which
  // would read as a month with no income.
  if (!report) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">Revenue &amp; sessions</h2>
        <p className="mt-2 text-sm text-muted">The report couldn&rsquo;t be loaded just now. Refresh the page to try again.</p>
      </section>
    )
  }
  const unmarkedTotal = report.months.reduce((n, m) => n + m.sessionsUnmarked, 0)

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <header className="mb-4">
        <h2 className="text-lg font-medium text-fg">Revenue &amp; sessions</h2>
        {/* Spacing around interpolations is explicit ({' '}) on purpose: JSX strips the
            whitespace at a line break next to an expression, which silently shipped
            "The last 6months." — invisible in review, obvious to a reader. */}
        <p className="mt-1 text-sm text-muted">
          The last {report.monthCount}{' '}
          months. Paid orders only — abandoned checkouts don&rsquo;t count.
        </p>
      </header>

      <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-elevated px-3 py-2">
          <dt className="text-xs text-subtle">Collected</dt>
          <dd className="mt-0.5 text-lg tabular-nums text-fg">
            {formatMoney(report.totalRevenueCents)}
          </dd>
        </div>
        <div className="rounded-lg border border-border bg-elevated px-3 py-2">
          <dt className="text-xs text-subtle">Sessions delivered</dt>
          <dd className="mt-0.5 text-lg tabular-nums text-fg">{report.totalSessions}</dd>
        </div>
        <div className="col-span-2 rounded-lg border border-border bg-elevated px-3 py-2 sm:col-span-1">
          {/* Not income. Sessions already paid for and still owed — the number that matters
              if he ever stops trading, and the one most easily mistaken for profit. */}
          <dt className="text-xs text-subtle">Credits owed</dt>
          <dd className="mt-0.5 text-lg tabular-nums text-fg">{report.outstandingCredits}</dd>
        </div>
      </dl>

      {/* Wide content scrolls in its own container so the page body never scrolls sideways. */}
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full min-w-[26rem] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-subtle">
              <th scope="col" className="py-2 pr-3 font-normal">
                Month
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-normal">
                Collected
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-normal">
                Delivered
              </th>
              <th scope="col" className="py-2 text-right font-normal">
                No-shows
              </th>
            </tr>
          </thead>
          <tbody>
            {report.months.map((m) => (
              <tr key={m.month} className="border-b border-border/60 last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-normal text-fg">
                  {m.label}
                </th>
                <td className="py-2 pr-3 text-right tabular-nums text-fg">
                  {formatMoney(m.revenueCents)}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums text-fg">
                  {m.sessionsDelivered}
                  {m.sessionsUnmarked > 0 && (
                    <span
                      className="ml-1 text-xs text-warning"
                      title={`${m.sessionsUnmarked} confirmed session${m.sessionsUnmarked === 1 ? '' : 's'} in the past that ${m.sessionsUnmarked === 1 ? 'was' : 'were'} never marked completed`}
                    >
                      +{m.sessionsUnmarked}?
                    </span>
                  )}
                </td>
                <td className="py-2 text-right tabular-nums text-muted">{m.noShows}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {unmarkedTotal > 0 && (
        <p className="mt-3 text-xs text-warning">
          {unmarkedTotal} past session{unmarkedTotal === 1 ? '' : 's'}{' '}
          still marked &ldquo;confirmed&rdquo; rather than completed, so{' '}
          {unmarkedTotal === 1 ? 'it is' : 'they are'} not counted as delivered. Mark{' '}
          {unmarkedTotal === 1 ? 'it' : 'them'} off on the schedule to include{' '}
          {unmarkedTotal === 1 ? 'it' : 'them'}.
        </p>
      )}
    </section>
  )
}
