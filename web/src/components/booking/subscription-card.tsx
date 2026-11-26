'use client'

import { useActionState } from 'react'
import { openBillingPortal, type ActionState } from '@/app/actions/billing'
import { MiniSubmit } from '@/components/ui/form'
import type { SubscriptionRow } from '@/lib/scheduling-data'
import { hasNoSessions } from '@/lib/package-text'

const STATUS_LABEL: Record<string, { text: string; tone: string }> = {
  active: { text: 'Active', tone: 'bg-brand/15 text-brand' },
  past_due: { text: 'Payment failed', tone: 'bg-danger/15 text-danger' },
  paused: { text: 'Paused', tone: 'bg-elevated text-muted' },
  canceled: { text: 'Cancelled', tone: 'bg-elevated text-subtle' },
}

function ManageButton({ id, disabled }: { id: string; disabled: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(openBillingPortal, undefined)
  return (
    <form action={action} className="flex flex-col items-end">
      <input type="hidden" name="subscriptionId" value={id} />
      {disabled ? (
        <span className="text-xs text-muted">Available after the first renewal</span>
      ) : (
        <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
          Manage
        </MiniSubmit>
      )}
      {state?.error && <span className="mt-1 text-xs text-danger">{state.error}</span>}
    </form>
  )
}

// A client's recurring plan. Cancelling, changing a card and invoices all live in
// Stripe's hosted portal — our webhooks sync whatever happens there back to us.
export function SubscriptionCard({ subscriptions }: { subscriptions: SubscriptionRow[] }) {
  if (subscriptions.length === 0) return null
  return (
    <ul className="mt-4 space-y-2">
      {subscriptions.map((s) => {
        const status = STATUS_LABEL[s.status] ?? { text: s.status, tone: 'bg-elevated text-muted' }
        return (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm text-fg">{s.packageName ?? 'Subscription'}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>
                  {status.text}
                </span>
              </div>
              <p className="mt-0.5 text-xs tabular-nums text-muted">
                {hasNoSessions(s.sessionsPerCycle)
                  ? 'Online coaching'
                  : `${s.sessionsPerCycle} session${s.sessionsPerCycle === 1 ? '' : 's'} per cycle`}
                {s.currentPeriodEnd
                  ? ` · ${s.status === 'past_due' ? 'was due' : 'renews'} ${new Date(
                      s.currentPeriodEnd,
                    ).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                  : ''}
              </p>
              {s.status === 'past_due' && (
                <p className="mt-1 text-xs text-danger">
                  Update your payment method to keep your sessions coming.
                </p>
              )}
            </div>
            <ManageButton id={s.id} disabled={!s.hasBillingProfile} />
          </li>
        )
      })}
    </ul>
  )
}
