'use client'

import { useEffect, useState } from 'react'
import { BellAlertIcon, BellSlashIcon } from '@heroicons/react/24/outline'
import { deletePushSubscription, savePushSubscription } from '@/app/actions/push'

// The VAPID public key is safe on the client — it's the applicationServerKey the browser
// needs to create a subscription. The private half never leaves the server.
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY

// A base64url VAPID key has to be handed to pushManager.subscribe as a Uint8Array. Back it
// with an explicit ArrayBuffer so it satisfies BufferSource (a bare Uint8Array widens to
// ArrayBufferLike, which the DOM type rejects).
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(normalized)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function keysFrom(sub: PushSubscription): { endpoint: string; p256dh: string; auth: string } | null {
  const json = sub.toJSON()
  const p256dh = json.keys?.p256dh
  const auth = json.keys?.auth
  if (!json.endpoint || !p256dh || !auth) return null
  return { endpoint: json.endpoint, p256dh, auth }
}

type Status = 'loading' | 'unsupported' | 'off' | 'on' | 'denied'

// What actually arrives, by side. The single sentence that used to sit here ("new check-ins,
// replies, and bookings") had gone stale as notices were added: on 2026-11-07 he asked for
// workout-finished alerts, which had been arriving since 2026-11-06, because this said nothing
// about them. When a notice is added, name it here.
export const PUSH_COVERS = {
  trainer:
    'This device will alert you when a client books, cancels or requests a session, checks in, finishes a workout, sends a form check or a message, or buys a package, and a week before a client\'s program runs out.',
  client:
    'This device will alert you to session reminders, booking changes, check-ins and workouts due, messages and replies from your trainer, packages sent to you, and progress reports.',
} as const

export function PushToggle({ audience }: { audience: keyof typeof PUSH_COVERS }) {
  const [status, setStatus] = useState<Status>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Establish the current state on mount: is push even supported here, has permission been
  // granted/denied, and is there already a live subscription for this browser?
  useEffect(() => {
    let cancelled = false
    async function init() {
      const supported =
        typeof window !== 'undefined' &&
        'serviceWorker' in navigator &&
        'PushManager' in window &&
        'Notification' in window &&
        !!VAPID_PUBLIC_KEY
      if (!supported) {
        if (!cancelled) setStatus('unsupported')
        return
      }
      if (Notification.permission === 'denied') {
        if (!cancelled) setStatus('denied')
        return
      }
      try {
        const reg = await navigator.serviceWorker.ready
        const sub = await reg.pushManager.getSubscription()
        if (!cancelled) setStatus(sub ? 'on' : 'off')
      } catch {
        if (!cancelled) setStatus('off')
      }
    }
    init()
    return () => {
      cancelled = true
    }
  }, [])

  async function enable() {
    setBusy(true)
    setError(null)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setStatus(permission === 'denied' ? 'denied' : 'off')
        return
      }
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY!),
      })
      const keys = keysFrom(sub)
      if (!keys) {
        setError("Couldn't read this browser's push keys. Try again.")
        return
      }
      const res = await savePushSubscription(keys, navigator.userAgent)
      if (res.error) {
        setError(res.error)
        // Roll back the browser subscription so we don't leave a live one we can't send to.
        await sub.unsubscribe().catch(() => {})
        return
      }
      setStatus('on')
    } catch {
      setError("Couldn't turn on notifications. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    setError(null)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      const endpoint = sub?.endpoint
      await sub?.unsubscribe().catch(() => {})
      if (endpoint) await deletePushSubscription(endpoint)
      setStatus('off')
    } catch {
      setError("Couldn't turn off notifications. Try again.")
    } finally {
      setBusy(false)
    }
  }

  // Nothing to show where push can't work — no dead control taking up space.
  if (status === 'loading' || status === 'unsupported') return null

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-medium text-fg">
            {status === 'on' ? (
              <BellAlertIcon className="h-4 w-4 text-brand" aria-hidden />
            ) : (
              <BellSlashIcon className="h-4 w-4 text-muted" aria-hidden />
            )}
            Push notifications
          </h3>
          <p className="text-xs text-subtle">
            {status === 'on'
              ? PUSH_COVERS[audience]
              : status === 'denied'
                ? 'Notifications are blocked for this site. Re-enable them in your browser or phone settings, then reload.'
                : 'Get alerted on this device the moment something needs you.'}
          </p>
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>

        {status !== 'denied' && (
          <button
            type="button"
            onClick={status === 'on' ? disable : enable}
            disabled={busy}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg border border-border px-3 text-sm text-fg transition-[transform,border-color] duration-100 ease-out hover:border-border-strong active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? '…' : status === 'on' ? 'Turn off' : 'Turn on'}
          </button>
        )}
      </div>
    </div>
  )
}
