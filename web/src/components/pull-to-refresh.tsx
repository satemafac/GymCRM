'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { cn } from '@/lib/utils'

const THRESHOLD = 72 // px of pull before a release refreshes
const MAX_PULL = 110 // resistance ceiling, so the sheet never drags arbitrarily far

// Pull-to-refresh, replacing the Refresh button.
//
// Touch only: there is no equivalent gesture with a mouse, and desktop already has browser
// reload plus the silent 30s poll below. Only engages when the page is genuinely at the top
// AND the first move is vertical, so it never hijacks a horizontal swipe or a mid-page drag.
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
  const start = useRef<{ x: number; y: number } | null>(null)
  const active = useRef(false)

  // The silent poll the Refresh button used to sit beside. Paused while hidden so a
  // backgrounded tab isn't hammering the database.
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
    // The refresh is a server round-trip with no completion event we can await here, so
    // the indicator runs for a fixed beat. Long enough to read as deliberate, short enough
    // not to feel stuck.
    window.setTimeout(() => setRefreshing(false), 600)
  }, [router])

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      if (refreshing || window.scrollY > 0 || e.touches.length !== 1) return
      const t = e.touches[0]
      start.current = { x: t.clientX, y: t.clientY }
      active.current = false
    }

    const onMove = (e: TouchEvent) => {
      if (!start.current || refreshing) return
      const t = e.touches[0]
      const dy = t.clientY - start.current.y
      const dx = t.clientX - start.current.x

      // Claim the gesture only once it is clearly a downward drag, not a sideways one.
      if (!active.current) {
        if (dy < 8 || Math.abs(dx) > Math.abs(dy)) {
          if (Math.abs(dx) > 8) start.current = null
          return
        }
        active.current = true
      }
      if (window.scrollY > 0) {
        start.current = null
        active.current = false
        setPull(0)
        return
      }
      // Square-root resistance: the sheet follows the finger closely at first, then
      // stiffens, which is what makes the gesture feel physical rather than linear.
      setPull(Math.min(MAX_PULL, Math.sqrt(Math.max(0, dy)) * 7))
    }

    const onEnd = () => {
      if (active.current && pull >= THRESHOLD) finish()
      else setPull(0)
      start.current = null
      active.current = false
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

  return (
    <>
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center"
        style={{
          paddingTop: `calc(env(safe-area-inset-top) + ${refreshing ? 12 : Math.round(pull * 0.5)}px)`,
          opacity: visible ? 1 : 0,
          transition: pull > 0 ? 'none' : 'opacity 200ms ease-out, padding-top 200ms ease-out',
        }}
      >
        <span
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card shadow-lg',
            armed || refreshing ? 'text-brand' : 'text-muted',
          )}
        >
          <ArrowPathIcon
            className={cn('h-4 w-4', refreshing && 'motion-safe:animate-spin')}
            style={
              refreshing ? undefined : { transform: `rotate(${Math.round(pull * 2.4)}deg)` }
            }
            aria-hidden
          />
          <span className="sr-only">
            {refreshing ? 'Refreshing' : armed ? 'Release to refresh' : 'Pull to refresh'}
          </span>
        </span>
      </div>

      {/* Follow the finger. transform only — animating height or margin would reflow the
          whole page on every touchmove. */}
      <div
        style={{
          transform: pull > 0 ? `translateY(${Math.round(pull * 0.4)}px)` : undefined,
          transition: pull > 0 ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {children}
      </div>
    </>
  )
}
