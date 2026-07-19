'use client'

import { useActionState } from 'react'
import { markNotificationsRead, type ActionState } from '@/app/actions/notifications'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn } from '@/lib/utils'
import type { NotificationRow } from '@/lib/scheduling-data'

// Relative time, coarse on purpose — "3h" reads better than a timestamp in a feed.
function ago(iso: string): string {
  const secs = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (secs < 60) return 'just now'
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  return days < 7
    ? `${days}d`
    : new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// Unread items get a dot; failures carry the danger tone so a declined payment stands out.
const TONE: Record<string, string> = {
  subscription_payment_failed: 'bg-danger',
  booking_declined: 'bg-warning',
}

export function NotificationList({
  items,
  unread,
}: {
  items: NotificationRow[]
  unread: number
}) {
  const [state, action] = useActionState<ActionState, FormData>(markNotificationsRead, undefined)
  useActionRefresh(state)

  return (
    <div>
      {unread > 0 && (
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm text-muted">
            <span className="tabular-nums text-fg">{unread}</span> unread
          </p>
          <form action={action}>
            <button
              type="submit"
              className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              Mark all read
            </button>
          </form>
        </div>
      )}

      <ul className="divide-y divide-border/60">
        {items.map((n) => (
          <li key={n.id} className={cn('flex items-start gap-3 py-3', !n.readAt && 'bg-elevated/40')}>
            <span
              className={cn(
                'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                n.readAt ? 'bg-transparent' : (TONE[n.type] ?? 'bg-brand'),
              )}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-fg">{n.title}</p>
              {n.body && <p className="mt-0.5 text-xs text-muted">{n.body}</p>}
            </div>
            {/* Relative time is clock-derived, so SSR and hydration can legitimately
                disagree by a tick ("just now" vs "1m"). */}
            <span className="shrink-0 text-xs tabular-nums text-subtle" suppressHydrationWarning>
              {ago(n.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
