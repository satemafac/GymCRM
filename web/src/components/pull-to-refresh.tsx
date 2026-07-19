'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { cn } from '@/lib/utils'

const THRESHOLD = 64 // px of *resisted* travel before a release refreshes
const DIRECTION_LOCK = 8 // px before we decide the gesture is vertical

// Apple's rubber-band curve (Designing Fluid Interfaces). The further past the boundary you
// drag, the less the surface follows — resistance rises continuously instead of stopping
// dead, which is what makes an edge feel physical rather than frozen.
function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot))
}

// Apple's momentum projection — where a flick would come to rest. Deliberately the
// exponential-decay form they ship, not the v²/2a from physics class, which decelerates
// wrongly and feels heavy.
function project(velocity: number, decelerationRate = 0.998) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate)
}

// Pull-to-refresh.
//
// Touch only: there is no mouse equivalent, and desktop keeps browser reload plus the
// silent poll below. Engages only at scroll top and once the drag is clearly vertical, so
// it never hijacks a horizontal swipe.
export function PullToRefresh({
  children,
  intervalMs = 30000,
}: {
  children: React.ReactNode
  intervalMs?: number
}) {
  const router = useRouter()
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  const start = useRef<{ y: number; x: number } | null>(null)
  const active = useRef(false)
  // Short position history — velocity at release needs the recent trend, not the last
  // two points, which are noisy at 120Hz.
  const history = useRef<{ y: number; t: number }[]>([])

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh()
    }, intervalMs)
    return () => clearInterval(id)
  }, [router, intervalMs])

  const finish = useCallback(() => {
    setRefreshing(true)
    setPull(0)
    router.refresh()
    window.setTimeout(() => setRefreshing(false), 550)
  }, [router])

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      if (refreshing || window.scrollY > 0 || e.touches.length !== 1) return
      const t = e.touches[0]
      start.current = { y: t.clientY, x: t.clientX }
      history.current = [{ y: t.clientY, t: performance.now() }]
      active.current = false
    }

    const onMove = (e: TouchEvent) => {
      if (!start.current || refreshing) return
      const t = e.touches[0]
      const dy = t.clientY - start.current.y
      const dx = t.clientX - start.current.x

      if (!active.current) {
        // Detect direction before committing, then cancel the loser — a horizontal swipe
        // must never be stolen by the refresh gesture.
        if (Math.abs(dx) > DIRECTION_LOCK && Math.abs(dx) > Math.abs(dy)) {
          start.current = null
          return
        }
        if (dy < DIRECTION_LOCK) return
        active.current = true
      }
      if (window.scrollY > 0) {
        start.current = null
        active.current = false
        setPull(0)
        return
      }

      history.current.push({ y: t.clientY, t: performance.now() })
      if (history.current.length > 6) history.current.shift()

      setPull(rubberband(dy, window.innerHeight))
    }

    const onEnd = () => {
      if (active.current) {
        // Velocity over the recent history, then project where the flick was heading.
        // A fast short flick should trigger; a slow long drag that stopped should not.
        const h = history.current
        const first = h[0]
        const last = h[h.length - 1]
        const dt = last && first ? last.t - first.t : 0
        const velocity = dt > 0 ? ((last.y - first.y) / dt) * 1000 : 0
        const projected = pull + project(velocity) * 0.15

        if (projected >= THRESHOLD) finish()
        else setPull(0)
      } else {
        setPull(0)
      }
      start.current = null
      active.current = false
      history.current = []
    }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: true })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onEnd)
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
    }
  }, [pull, refreshing, finish])

  const armed = pull >= THRESHOLD
  const visible = refreshing || pull > 0
  // Critically damped settle (bounce 0, ~0.4s response) approximated with a spring-shaped
  // bezier. No overshoot: releasing a pull that did not arm should feel like the surface
  // returning home, not springing back.
  const settle = 'transform 400ms cubic-bezier(0.22, 1, 0.36, 1)'

  return (
    <>
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center"
        style={{
          paddingTop: `calc(env(safe-area-inset-top) + ${refreshing ? 12 : Math.round(pull * 0.45)}px)`,
          opacity: visible ? Math.min(1, pull / (THRESHOLD * 0.6)) || (refreshing ? 1 : 0) : 0,
          transition: pull > 0 ? 'none' : 'opacity 200ms ease-out, padding-top 400ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <span
          className={cn(
            'app-material flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.06] bg-card/80 shadow-lg backdrop-blur-xl',
            armed || refreshing ? 'text-brand' : 'text-muted',
          )}
        >
          <ArrowPathIcon
            className={cn('h-4 w-4', refreshing && 'motion-safe:animate-spin')}
            // The spinner tracks the finger 1:1 while dragging — feedback during the
            // gesture, not only at the end.
            style={refreshing ? undefined : { transform: `rotate(${Math.round(pull * 2.6)}deg)` }}
            aria-hidden
          />
          <span className="sr-only">
            {refreshing ? 'Refreshing' : armed ? 'Release to refresh' : 'Pull to refresh'}
          </span>
        </span>
      </div>

      {/* transform only — animating height or margin would reflow the page every frame. */}
      <div
        style={{
          transform: pull > 0 ? `translate3d(0, ${Math.round(pull)}px, 0)` : undefined,
          transition: pull > 0 ? 'none' : settle,
        }}
      >
        {children}
      </div>
    </>
  )
}
