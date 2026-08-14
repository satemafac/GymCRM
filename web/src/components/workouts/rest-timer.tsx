'use client'

import { useEffect, useRef, useState } from 'react'
import { PlusIcon, XMarkIcon } from '@heroicons/react/24/outline'

// The rest timer.
//
// The trainer has always been able to prescribe `rest_seconds` on a workout; until now the
// client never saw it. It starts itself when a set is checked off, because the one moment a
// lifter will not reliably tap a button is the second after finishing a hard set.
//
// Deliberately driven by a wall-clock deadline rather than by decrementing a counter: a
// phone that locks or backgrounds a tab throttles timers, and a counter would drift or
// freeze. Comparing against a timestamp means it is always right when you look at it.

function mmss(total: number): string {
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function RestTimer({
  /** Epoch ms when rest ends, or null when no timer is running. */
  endsAt,
  label,
  onDismiss,
  onExtend,
}: {
  endsAt: number | null
  label: string | null
  onDismiss: () => void
  onExtend: (seconds: number) => void
}) {
  // The clock is read in a lazy initialiser and then only ever from the interval — never
  // during render, which the React compiler rightly treats as impure. The caller remounts
  // this component per rest period (see the `key` where it is used), so the initialiser
  // runs exactly when a timer starts and `now` is never stale.
  const [now, setNow] = useState(() => Date.now())
  const buzzed = useRef(false)

  // Tick once a second — the display's smallest unit — and stop dead at zero. A client who
  // walks off without dismissing an expired timer had this re-rendering a screen full of
  // controlled inputs four times a second for the rest of the session, on a phone, while a
  // screen reader re-announced the countdown on every tick.
  useEffect(() => {
    if (endsAt == null || Date.now() >= endsAt) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t >= endsAt) clearInterval(id)
    }, 1000)
    return () => clearInterval(id)
  }, [endsAt])

  const remaining = endsAt == null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000))
  const done = endsAt != null && remaining === 0

  // A short buzz the moment rest is up. Feature-detected: desktop and iOS Safari have no
  // vibration API, and the visible countdown is the real signal regardless.
  useEffect(() => {
    if (!done || buzzed.current) return
    buzzed.current = true
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate?.([120, 60, 120])
      } catch {
        // A refused vibration is not worth a broken timer.
      }
    }
  }, [done])

  if (endsAt == null) return null

  return (
    // Sticky rather than fixed: a fixed child would be captured by the pull-to-refresh
    // transform on the dashboard shell and ride down the screen. Sits above the tab bar.
    <div className="pointer-events-none sticky bottom-24 z-20 mt-3 flex justify-center">
      <div
        role="status"
        aria-live="polite"
        className={`app-material pointer-events-auto flex items-center gap-2 rounded-full border px-2 py-1.5 shadow-lg transition-colors ${
          done ? 'border-brand bg-brand/15' : 'border-border bg-card/90'
        }`}
      >
        <span className="pl-2 text-xs text-muted">{done ? 'Rest done' : 'Rest'}</span>
        <span
          className={`min-w-[3.25rem] text-center text-lg font-medium tabular-nums ${
            done ? 'text-brand' : 'text-fg'
          }`}
        >
          {mmss(remaining)}
        </span>
        {label && <span className="hidden max-w-32 truncate text-xs text-subtle sm:block">{label}</span>}

        <button
          type="button"
          onClick={() => onExtend(15)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-0.5 rounded-full px-2 text-xs text-muted transition-colors hover:text-fg"
          aria-label="Add 15 seconds of rest"
        >
          <PlusIcon className="h-3.5 w-3.5" aria-hidden />
          15s
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full text-muted transition-[transform,color] duration-100 ease-out hover:text-fg active:scale-90"
          aria-label="Skip rest"
        >
          <XMarkIcon className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}
