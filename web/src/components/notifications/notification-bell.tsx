'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { BellIcon } from '@heroicons/react/24/outline'
import { markNotificationsRead, type ActionState } from '@/app/actions/notifications'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn } from '@/lib/utils'
import type { NotificationRow } from '@/lib/scheduling-data'

// Relative time, coarse on purpose — "3h" reads better than a timestamp in a dropdown.
function ago(iso: string): string {
  const secs = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (secs < 60) return 'just now'
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  return days < 7 ? `${days}d` : new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// Unread items get a dot; failures get the danger tone so a declined payment stands out.
const TONE: Record<string, string> = {
  subscription_payment_failed: 'bg-danger',
  booking_declined: 'bg-warning',
}

export function NotificationBell({
  items,
  unread,
}: {
  items: NotificationRow[]
  unread: number
}) {
  const [open, setOpen] = useState(false)
  const [state, action] = useActionState<ActionState, FormData>(markNotificationsRead, undefined)
  useActionRefresh(state)
  const ref = useRef<HTMLDivElement>(null)

  // Close on outside click / Escape — a dropdown that traps you is worse than no dropdown.
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unread > 0 ? `Notifications (${unread} unread)` : 'Notifications'}
        aria-expanded={open}
        className="relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border px-3 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
      >
        <BellIcon className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold tabular-nums text-brand-foreground">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {/* The bell sits mid-header, so a right-anchored 320px panel runs off the left edge
          on a phone. Pin it to the viewport on small screens, anchor to the bell from sm up.
          Fixed elements are viewport-relative, so the body's safe-area padding does not
          reach this — it clears the status bar / Dynamic Island itself. */}
      {open && (
        <div className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)_+_4rem)] z-20 overflow-hidden rounded-xl border border-border bg-card shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-sm font-medium text-fg">Notifications</span>
            {unread > 0 && (
              <form action={action}>
                <button
                  type="submit"
                  className="cursor-pointer text-xs text-muted transition-colors hover:text-fg"
                >
                  Mark all read
                </button>
              </form>
            )}
          </div>

          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted">Nothing yet.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {items.map((n) => (
                <li
                  key={n.id}
                  className={cn(
                    'border-b border-border/60 px-4 py-3 last:border-b-0',
                    !n.readAt && 'bg-elevated',
                  )}
                >
                  <div className="flex items-start gap-2">
                    <span
                      className={cn(
                        'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                        n.readAt ? 'bg-transparent' : (TONE[n.type] ?? 'bg-brand'),
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-fg">{n.title}</p>
                      {n.body && <p className="mt-0.5 text-xs text-muted">{n.body}</p>}
                    </div>
                    {/* Relative time is computed from the clock, so the server's value and
                        the browser's can differ by a tick ("just now" vs "1m"). This is the
                        case suppressHydrationWarning exists for. */}
                    <span
                      className="shrink-0 text-xs tabular-nums text-subtle"
                      suppressHydrationWarning
                    >
                      {ago(n.createdAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
