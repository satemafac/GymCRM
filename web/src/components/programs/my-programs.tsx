import { formatDateTime } from '@/lib/utils'
import type { PurchasedProgram } from '@/lib/program-data'

// What a buyer gets for their money, inside the app.
//
// Without this the funnel ends in an empty dashboard: someone pays, an account appears, and
// there is nothing in it — which is exactly what happened to the first real purchase.
//
// The programme's description IS the deliverable today. That is honest for a written plan and
// clearly not the end state; attaching real workout templates to a programme is the next step,
// and until it exists this at least hands over what was bought.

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
        {programs.map((p) => (
          <li key={p.purchaseId} className="rounded-lg border border-border bg-elevated p-4">
            <h3 className="text-base font-medium text-fg">{p.title}</h3>
            {p.summary && <p className="mt-1 text-sm text-muted">{p.summary}</p>}
            {p.description && (
              <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-fg">
                {p.description}
              </div>
            )}
            <p className="mt-3 text-xs tabular-nums text-subtle">
              Bought {formatDateTime(p.purchasedAt)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
