'use client'

import { useOptimistic, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  BellIcon,
  BoltIcon,
  CalendarDaysIcon,
  ChevronRightIcon,
  ClipboardDocumentListIcon,
  CreditCardIcon,
  ExclamationTriangleIcon,
  VideoCameraIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import { clearNotifications, markNotificationsRead } from '@/app/actions/notifications'
import { cn, STUDIO_TIME_ZONE } from '@/lib/utils'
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
    : new Date(iso).toLocaleDateString('en-US', {
        timeZone: STUDIO_TIME_ZONE,
        month: 'short',
        day: 'numeric',
      })
}

// An icon per kind so the feed is scannable without reading every line. Prefix-matched so a
// new booking_* / check_in_* type is covered without a code change.
function iconFor(type: string) {
  if (type === 'subscription_payment_failed') return ExclamationTriangleIcon
  if (type.startsWith('booking')) return CalendarDaysIcon
  if (type.startsWith('check_in')) return ClipboardDocumentListIcon
  if (type.startsWith('form_video')) return VideoCameraIcon
  // Workouts and programs (workout_completed, workout_reminder, program_ending): the Workouts tab's bolt.
  if (type.startsWith('workout') || type.startsWith('program')) return BoltIcon
  if (type.startsWith('subscription') || type.startsWith('package') || type.startsWith('credits'))
    return CreditCardIcon
  return BellIcon
}

// Failures carry a colour so a declined payment or booking doesn't read as routine.
function toneFor(type: string): string {
  if (type === 'subscription_payment_failed') return 'text-danger'
  if (type === 'booking_declined') return 'text-warning'
  return 'text-muted'
}

type Opt =
  | { kind: 'read'; id: string }
  | { kind: 'readAll' }
  | { kind: 'dismiss'; id: string }
  | { kind: 'clearAll' }

function apply(state: NotificationRow[], op: Opt): NotificationRow[] {
  switch (op.kind) {
    case 'read':
      return state.map((n) => (n.id === op.id ? { ...n, readAt: n.readAt ?? 'optimistic' } : n))
    case 'readAll':
      return state.map((n) => ({ ...n, readAt: n.readAt ?? 'optimistic' }))
    case 'dismiss':
      return state.filter((n) => n.id !== op.id)
    case 'clearAll':
      return []
  }
}

export function NotificationList({ items, isCoach }: { items: NotificationRow[]; isCoach: boolean }) {
  const router = useRouter()
  const [list, optimize] = useOptimistic(items, apply)
  const [, startTransition] = useTransition()

  const unread = list.filter((n) => !n.readAt).length

  // Optimistic update first (instant feedback), then the server call, then a refresh so the
  // page and the tab-bar badge reconcile with the real state.
  const run = (op: Opt, server: () => Promise<{ error?: string }>) => {
    startTransition(async () => {
      optimize(op)
      await server()
      router.refresh()
    })
  }

  if (list.length === 0) {
    return (
      <div className="py-10 text-center">
        <span
          className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-muted"
          aria-hidden
        >
          <BellIcon className="h-6 w-6" />
        </span>
        <p className="text-sm text-muted">
          {isCoach
            ? 'Booking requests, purchases and renewals will show up here.'
            : 'Confirmations and updates from your trainer will show up here.'}
        </p>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {unread > 0 ? (
            <>
              <span className="tabular-nums text-fg">{unread}</span> unread
            </>
          ) : (
            'All caught up'
          )}
        </p>
        <div className="flex items-center gap-1">
          {unread > 0 && (
            <button
              type="button"
              onClick={() => run({ kind: 'readAll' }, () => markNotificationsRead(null))}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              Mark all read
            </button>
          )}
          <button
            type="button"
            onClick={() => run({ kind: 'clearAll' }, () => clearNotifications(null))}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-sm text-muted transition-colors hover:text-danger"
          >
            Clear all
          </button>
        </div>
      </div>

      <ul className="-mx-2 space-y-0.5">
        {list.map((n) => {
          const Icon = iconFor(n.type)
          const linked = !!n.link
          const inner = (
            <>
              <span
                className={cn(
                  'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-elevated',
                  toneFor(n.type),
                )}
                aria-hidden
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  {!n.readAt && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-brand" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1 truncate text-sm text-fg">{n.title}</span>
                  <span
                    className="shrink-0 text-xs tabular-nums text-subtle"
                    suppressHydrationWarning
                  >
                    {ago(n.createdAt)}
                  </span>
                </span>
                {n.body && (
                  <span className="mt-0.5 block truncate text-xs text-muted">{n.body}</span>
                )}
              </span>
              {linked && (
                <ChevronRightIcon
                  className="mt-2 h-4 w-4 shrink-0 self-start text-subtle"
                  aria-hidden
                />
              )}
            </>
          )

          return (
            <li
              key={n.id}
              className={cn('flex items-stretch gap-1 rounded-lg', !n.readAt && 'bg-elevated/40')}
            >
              {linked ? (
                <Link
                  href={n.link!}
                  onClick={(e) => {
                    // An unread notification must be MARKED read before we leave — firing
                    // the action and letting Link navigate cancels the request in flight, so
                    // read_at never got written. Hold navigation for the one round trip, then
                    // push. Already-read rows navigate immediately with no interception.
                    if (n.readAt) return
                    e.preventDefault()
                    startTransition(async () => {
                      await markNotificationsRead([n.id])
                      router.push(n.link!)
                    })
                  }}
                  className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-2 py-3 transition-[transform,background-color] duration-100 ease-out hover:bg-elevated/60 active:scale-[0.99]"
                >
                  {inner}
                </Link>
              ) : (
                <div className="flex min-w-0 flex-1 items-start gap-3 px-2 py-3">{inner}</div>
              )}

              <button
                type="button"
                onClick={() => run({ kind: 'dismiss', id: n.id }, () => clearNotifications([n.id]))}
                aria-label={`Dismiss: ${n.title}`}
                className="flex min-h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-subtle transition-colors hover:text-danger"
              >
                <XMarkIcon className="h-4 w-4" aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
