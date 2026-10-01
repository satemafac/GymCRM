// When the dashboard's silent auto-refresh fires. Pure — no DOM, no React — so the timing
// rules are unit-tested (scripts/verify-refresh-policy.ts) and PullToRefresh only wires events.
//
// Why the rules exist: a router.refresh() is the most expensive idle code path in the app. It
// re-renders the whole current page on the server, AND in Next 16 it invalidates the client
// prefetch cache, so every <Link> in the viewport is re-prefetched too. On the trainer's
// Workouts page that was 11 requests (22 function invocations, 27 Supabase calls) every 30s for
// as long as a tab sat visible — measured on prod 2026-09-27. Polling blind at that rate is
// only worth it while someone is actually there.

/** Cadence while someone has used the page recently. */
export const ACTIVE_POLL_MS = 30_000
/** No input for this long and the page counts as idle. */
export const IDLE_AFTER_MS = 2 * 60_000
/** Cadence for an idle page left on screen — a front-desk monitor still catches new bookings. */
export const IDLE_POLL_MS = 5 * 60_000
// Interval timers drift by a few ms. Without slack a tick landing at 29,998ms since the last
// refresh would skip, and the cadence would silently double to 60s.
const TICK_SLACK_MS = 2_000

export type AutoRefreshOptions = {
  refresh: () => void
  isVisible: () => boolean
  now?: () => number
  activePollMs?: number
  idleAfterMs?: number
  idlePollMs?: number
}

export function createAutoRefresh({
  refresh,
  isVisible,
  // Read at call time, not captured, so a faked clock can fast-forward it.
  now = () => Date.now(),
  activePollMs = ACTIVE_POLL_MS,
  idleAfterMs = IDLE_AFTER_MS,
  idlePollMs = IDLE_POLL_MS,
}: AutoRefreshOptions) {
  // What is on screen was rendered just now, by someone who just opened the page.
  let lastRefresh = now()
  let lastActivity = now()

  const run = () => {
    lastRefresh = now()
    refresh()
    return true
  }

  return {
    /** Runs every activePollMs. Hidden pages never refresh; idle ones back off. */
    tick(): boolean {
      if (!isVisible()) return false
      const t = now()
      const every = t - lastActivity >= idleAfterMs ? idlePollMs : activePollMs
      return t - lastRefresh >= every - TICK_SLACK_MS ? run() : false
    },
    /** Pointer, key, wheel, touch or scroll input. */
    activity() {
      lastActivity = now()
    },
    /**
     * The tab became visible again or the window regained focus: that is someone arriving, so
     * refresh at once if what they are looking at is stale, rather than on the next tick.
     */
    returned(): boolean {
      if (!isVisible()) return false
      lastActivity = now()
      return now() - lastRefresh >= activePollMs ? run() : false
    },
    /** Fresh data arrived another way — a navigation or a manual pull. */
    fresh() {
      lastRefresh = now()
    },
  }
}

export type AutoRefresh = ReturnType<typeof createAutoRefresh>
