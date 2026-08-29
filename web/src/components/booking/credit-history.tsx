import {
  creditAmountLabel,
  creditLabel,
  creditWhen,
  isForfeit,
  type CreditEntry,
} from '@/lib/credit-history'

// Where every session credit went.
//
// The ledger has recorded each movement since Phase 1 and nothing ever surfaced it — the
// audit trail existed and was unreadable. The case that made it worth building is the one
// that prompted the expiry work: a client saying "I paid for four in October", with no
// screen anywhere that could answer her.
//
// Collapsed by default. It is a reference, consulted when a number is disputed, not
// something either side needs in their face on every visit.
export function CreditHistory({
  entries,
  emptyLabel = 'No credit history yet.',
  summary = 'Credit history',
}: {
  entries: CreditEntry[]
  emptyLabel?: string
  summary?: string
}) {
  return (
    <details className="rounded-2xl border border-border bg-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-fg transition-colors hover:text-brand sm:px-6">
        <span>{summary}</span>
        <span className="text-xs tabular-nums text-muted">
          {entries.length > 0 ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : '—'}
        </span>
      </summary>

      <div className="border-t border-border px-4 py-3 sm:px-6">
        {entries.length === 0 ? (
          <p className="text-sm text-muted">{emptyLabel}</p>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((e) => (
              <li key={e.id} className="flex items-baseline justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm text-fg">{creditLabel(e.type)}</p>
                  <p className="text-xs text-subtle">
                    <span className="tabular-nums">{creditWhen(e)}</span>
                    {e.note ? ` · ${e.note}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {/* Green for credits in, amber for a forfeit, muted for a spend — the three
                      outcomes a client cares to tell apart at a glance. */}
                  <p
                    className={`text-sm tabular-nums ${
                      isForfeit(e)
                        ? 'text-warning'
                        : e.amount > 0
                          ? 'text-brand'
                          : 'text-muted'
                    }`}
                  >
                    {creditAmountLabel(e)}
                  </p>
                  <p className="text-xs tabular-nums text-subtle">{e.balanceAfter} left</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  )
}
