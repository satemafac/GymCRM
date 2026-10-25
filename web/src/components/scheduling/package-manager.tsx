'use client'

import { useActionState, useState } from 'react'
import { createPackage, setPackageActive, type ActionState } from '@/app/actions/scheduling'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { formatMoney } from '@/lib/utils'
import { RowAction } from './row-action'
import type { PackageRow } from '@/lib/scheduling-data'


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
          <Select
            id="pkg-kind"
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className={selectClass}
          >
            <option value="package">One-off package</option>
            <option value="subscription">Subscription</option>
          </Select>
        </div>
        {kind === 'subscription' && (
          <div>
            <Label htmlFor="pkg-interval">Billing interval</Label>
            <select id="pkg-interval" name="interval" defaultValue="month" className={selectClass}>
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
        {/* Only meaningful for one-off packages: subscription credits don't expire while
            the client is paying, so a validity on a subscription would never fire. The
            column has existed since Phase 1 with no input, so every package ever created
            was saved with a null validity and nothing could expire. */}
        {kind === 'package' && (
          <div>
            <Label htmlFor="pkg-validity">Expires after (days)</Label>
            <Input
              id="pkg-validity"
              name="creditValidityDays"
              type="number"
              min="1"
              max="3650"
              placeholder="Uses your policy"
              className="tabular-nums"
            />
          </div>
        )}
        <div className="sm:col-span-2">
          <Label htmlFor="pkg-desc">Description (optional)</Label>
          <Input id="pkg-desc" name="description" />
        </div>
        <label className="flex cursor-pointer items-start gap-2 sm:col-span-2">
          <input
            type="checkbox"
            name="grantsProgramming"
            className="mt-1 h-4 w-4 cursor-pointer accent-brand"
          />
          <span className="text-sm text-muted">
            <span className="text-fg">Unlocks programming</span> — buying this switches an
            in-person client to hybrid, so they get workouts. Never removes access.
          </span>
        </label>
        <div className="flex items-center gap-3 sm:col-span-2">
          <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
            Create package
          </MiniSubmit>
          {state?.error && <span className="text-sm text-danger">{state.error}</span>}
          {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
        </div>
      </form>
    </div>
  )
}
