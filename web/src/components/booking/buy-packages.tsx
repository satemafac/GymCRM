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
  paymentsEnabled,
  clientId,
}: {
  packages: PackageRow[]
  paymentsEnabled: boolean
  clientId?: string
}) {
  if (packages.length === 0)
    return <p className="mt-2 text-sm text-muted">No packages available yet.</p>
  return (
    <ul className="mt-4 space-y-2">
      {packages.map((p) => (
        <li
          key={p.id}
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3"
        >
          <div>
            <span className="text-sm text-fg">{p.name}</span>
            <span className="ml-2 text-xs tabular-nums text-muted">
              {p.session_count} sessions · {formatMoney(p.price_cents, p.currency)}
              {p.kind === 'subscription' ? ` / ${p.interval ?? 'month'}` : ''}
            </span>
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
