'use client'

import { useState, useTransition } from 'react'
import { revokeProgramAccess, reissueProgramAccess } from '@/app/actions/program-access'
import { Input } from '@/components/ui/form'
import { formatMoney, formatDateTime } from '@/lib/utils'
import type { SaleRow } from '@/lib/program-data'

// Recent sales, and the two repairs a trainer needs when checkout collected the wrong address.
//
// Checkout takes the buyer's email as free text, so a typo is inevitable — and its cost is
// lopsided: the real buyer never gets in, and the sign-in link lands in a stranger's inbox.
// Both halves are fixable here and nowhere else.

function SaleActions({ sale }: { sale: SaleRow }) {
  const [, startTransition] = useTransition()
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null)
  const [email, setEmail] = useState('')
  const [confirming, setConfirming] = useState(false)

  // An account is attached, so removal is the relevant repair. Whether it is actually ours to
  // delete is decided by the ACTION, not here — it checks the sale's origin and, for older
  // sales that predate that flag, whether the account has ever been signed into. Hiding the
  // button on the flag alone made exactly the sales this feature exists to rescue unfixable.
  if (sale.provisioned) {
    return (
      <div className="flex flex-col items-end gap-1">
        {confirming ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                startTransition(async () => {
                  const res = await revokeProgramAccess(sale.id)
                  setMsg(res)
                  setConfirming(false)
                })
              }
              className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-danger px-3 text-xs text-danger transition-colors hover:bg-danger/10"
            >
              Remove access
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="inline-flex min-h-11 cursor-pointer items-center px-2 text-xs text-muted transition-colors hover:text-fg"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex min-h-11 cursor-pointer items-center px-2 text-xs text-subtle transition-colors hover:text-danger"
            title="Deletes the account and kills any sign-in link already sent"
          >
            Wrong email?
          </button>
        )}
        {msg?.error && <span className="text-xs text-danger">{msg.error}</span>}
        {msg?.ok && <span className="text-xs text-brand">{msg.ok}</span>}
      </div>
    )
  }

  // Detached — either never provisioned, or access was just removed. Send it somewhere right.
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        <label className="sr-only" htmlFor={`reissue-${sale.id}`}>
          Correct email for {sale.programTitle}
        </label>
        <Input
          id={`reissue-${sale.id}`}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="their@email.com"
          className="w-48"
        />
        <button
          type="button"
          disabled={!email}
          onClick={() =>
            startTransition(async () => {
              const res = await reissueProgramAccess(sale.id, email)
              setMsg(res)
              if (res.ok) setEmail('')
            })
          }
          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg bg-brand px-3 text-xs text-brand-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Send link
        </button>
      </div>
      {msg?.error && <span className="text-xs text-danger">{msg.error}</span>}
      {msg?.ok && <span className="text-xs text-brand">{msg.ok}</span>}
    </div>
  )
}

export function SalesList({ sales }: { sales: SaleRow[] }) {
  if (sales.length === 0) return null

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <header className="mb-3">
        <h2 className="text-lg font-medium text-fg">Recent sales</h2>
        <p className="mt-1 text-sm text-muted">
          Where each programme was sent. If someone mistyped their email at checkout, fix it
          here — removing access also kills any sign-in link already in the wrong inbox.
        </p>
      </header>

      <ul className="space-y-2">
        {sales.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-3 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-fg">{s.buyerEmail}</p>
              <p className="mt-0.5 text-xs tabular-nums text-muted">
                {s.programTitle} · {formatMoney(s.amountCents, s.currency)} ·{' '}
                {formatDateTime(s.createdAt)}
                {!s.provisioned && <span className="ml-1 text-warning">· no account</span>}
              </p>
            </div>
            <SaleActions sale={s} />
          </li>
        ))}
      </ul>
    </section>
  )
}
