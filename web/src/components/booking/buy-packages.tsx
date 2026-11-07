'use client'

import { useActionState } from 'react'
import { startCheckout, type ActionState } from '@/app/actions/checkout'
import { MiniSubmit } from '@/components/ui/form'
import { formatMoney } from '@/lib/utils'
import type { PackageRow } from '@/lib/scheduling-data'

function BuyButton({ id, clientId }: { id: string; clientId?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(startCheckout, undefined)
  return (
    <form action={action} className="flex flex-col items-end">
      <input type="hidden" name="packageId" value={id} />
      {clientId && <input type="hidden" name="clientId" value={clientId} />}
      <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Buy</MiniSubmit>
      {state?.error && <span className="mt-1 text-xs text-danger">{state.error}</span>}
    </form>
  )
}

export function BuyPackages({
  packages,
  offered = [],
  paymentsEnabled,
  clientId,
}: {
  packages: PackageRow[]
  /** Sent to this client by their trainer (O22) — first, and buyable even when not in the shop. */
  offered?: PackageRow[]
  paymentsEnabled: boolean
  clientId?: string
}) {
  const offeredIds = new Set(offered.map((p) => p.id))
  const rows = [...offered.map((p) => ({ p, sent: true })), ...packages.filter((p) => !offeredIds.has(p.id)).map((p) => ({ p, sent: false }))]
  if (rows.length === 0) return <p className="mt-2 text-sm text-muted">No packages available yet.</p>
  return (
    <ul className="mt-4 space-y-2">
      {rows.map(({ p, sent }) => (
        <li
          key={p.id}
          className={`flex items-center justify-between gap-3 rounded-lg border bg-elevated px-4 py-3 ${sent ? 'border-brand/40' : 'border-border'}`}
        >
          <div className="min-w-0">
            {sent && <p className="mb-0.5 text-xs text-brand">Sent by your trainer</p>}
            {/* Two lines, not two spans side by side: beside the name, "6 sessions · $210.00"
                broke across lines on a phone, and the two ran together as "Delina6 sessions"
                for a screen reader (JSX keeps no space between them). */}
            <p className="text-sm text-fg">{p.name}</p>
            <p className="text-xs tabular-nums text-muted">
              {p.session_count} sessions · {formatMoney(p.price_cents, p.currency)}
              {p.kind === 'subscription' ? ` / ${p.interval ?? 'month'}` : ''}
            </p>
            {sent && p.description && <p className="mt-0.5 text-xs text-subtle">{p.description}</p>}
          </div>
          {paymentsEnabled ? (
            <BuyButton id={p.id} clientId={clientId} />
          ) : (
            <span className="text-xs text-muted">Payments coming soon</span>
          )}
        </li>
      ))}
    </ul>
  )
}
