'use client'

import { useActionState, useState } from 'react'
import { createPackage, setPackageActive, type ActionState } from '@/app/actions/scheduling'
import { Input, Label, MiniSubmit } from '@/components/ui/form'
import { formatMoney } from '@/lib/utils'
import { RowAction } from './row-action'
import type { PackageRow } from '@/lib/scheduling-data'

const selectCls =
  'w-full rounded-lg border border-border bg-elevated px-3 py-2 text-fg outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand'

export function PackageManager({ packages }: { packages: PackageRow[] }) {
  const [state, action] = useActionState<ActionState, FormData>(createPackage, undefined)
  const [price, setPrice] = useState('')
  const [kind, setKind] = useState('package')
  const cents = Math.round((Number(price) || 0) * 100)

  return (
    <div className="space-y-4">
      {packages.length > 0 && (
        <ul className="space-y-2">
          {packages.map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-2"
            >
              <div>
                <span className="text-sm text-fg">{p.name}</span>
                <span className="ml-2 text-xs tabular-nums text-muted">
                  {p.session_count} session(s) · {formatMoney(p.price_cents, p.currency)}
                  {p.kind === 'subscription' ? ` / ${p.interval ?? 'month'}` : ''}
                  {!p.is_active ? ' · archived' : ''}
                </span>
              </div>
              <RowAction
                action={setPackageActive}
                id={p.id}
                label={p.is_active ? 'Archive' : 'Activate'}
                extra={{ isActive: String(!p.is_active) }}
              />
            </li>
          ))}
        </ul>
      )}
      <form action={action} className="grid gap-3 sm:grid-cols-2">
        <input type="hidden" name="priceCents" value={cents} />
        <div className="sm:col-span-2">
          <Label htmlFor="pkg-name">Package name</Label>
          <Input id="pkg-name" name="name" placeholder="10-session pack" required />
        </div>
        <div>
          <Label htmlFor="pkg-kind">Type</Label>
          <select
            id="pkg-kind"
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className={selectCls}
          >
            <option value="package">One-off package</option>
            <option value="subscription">Subscription</option>
          </select>
        </div>
        {kind === 'subscription' && (
          <div>
            <Label htmlFor="pkg-interval">Billing interval</Label>
            <select id="pkg-interval" name="interval" defaultValue="month" className={selectCls}>
              <option value="month">Monthly</option>
              <option value="week">Weekly</option>
            </select>
          </div>
        )}
        <div>
          <Label htmlFor="pkg-count">Sessions {kind === 'subscription' ? 'per cycle' : ''}</Label>
          <Input id="pkg-count" name="sessionCount" type="number" min="0" defaultValue="10" required />
        </div>
        <div>
          <Label htmlFor="pkg-price">Price (USD)</Label>
          <Input
            id="pkg-price"
            type="number"
            min="0"
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="120.00"
            required
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="pkg-desc">Description (optional)</Label>
          <Input id="pkg-desc" name="description" />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2">
          <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
            Create package
          </MiniSubmit>
          {state?.error && <span className="text-sm text-danger">{state.error}</span>}
          {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
        </div>
      </form>
    </div>
  )
}
