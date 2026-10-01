// The dashboard's silent auto-refresh timing — pure unit tests, no browser.
//
// A refresh is one server render of the page plus a re-prefetch of every visible link (11
// requests on the trainer's Workouts page, measured on prod 2026-09-27), so the cadence IS the
// cost. Before this policy an idle tab refreshed every 30s for as long as it sat on screen:
// 120 refreshes an hour, 1,320 requests, from nobody.
import {
  ACTIVE_POLL_MS,
  IDLE_AFTER_MS,
  IDLE_POLL_MS,
  createAutoRefresh,
} from '../src/lib/refresh-policy'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const SEC = 1000
const MIN = 60 * SEC
const HOUR = 60 * MIN

// A page on a fake clock, driven the way the hook drives it: setInterval calls tick() every
// ACTIVE_POLL_MS from mount; `lateMs` delays individual ticks, as a busy main thread does.
function page({
  visible = true,
  lateMs = () => 0,
}: { visible?: boolean; lateMs?: (tick: number) => number } = {}) {
  let t = 0
  let isVisible = visible
  let tickNo = 0
  const refreshes: number[] = []
  const s = createAutoRefresh({
    refresh: () => refreshes.push(t),
    isVisible: () => isVisible,
    now: () => t,
  })
  // Move the clock to `to`, firing every interval tick due on the way.
  const until = (to: number) => {
    for (;;) {
      const at = (tickNo + 1) * ACTIVE_POLL_MS + lateMs(tickNo + 1)
      if (at > to) break
      tickNo++
      t = at
      s.tick()
    }
    t = to
  }
  const between = (from: number, to: number) => refreshes.filter((r) => r > from && r <= to)
  const gaps = (list: number[]) => list.slice(1).map((r, i) => r - list[i])
  return { s, refreshes, until, between, gaps, show: (v: boolean) => (isVisible = v) }
}

// --- the constants carry the saving -------------------------------------------------------
ok('active cadence is still 30s', ACTIVE_POLL_MS === 30 * SEC)
ok('idle means 2 minutes without input', IDLE_AFTER_MS === 2 * MIN)
ok('an idle page refreshes 10x less often (5 min)', IDLE_POLL_MS === 10 * ACTIVE_POLL_MS)

// --- someone using the page: unchanged from before ----------------------------------------
{
  const p = page()
  for (let at = 10 * SEC; at <= 5 * MIN; at += 10 * SEC) {
    p.until(at)
    p.s.activity()
  }
  ok('active page refreshes every 30s (10 in 5 min)', p.between(0, 5 * MIN).length === 10)
  ok('…at exactly 30s spacing', p.gaps(p.refreshes).every((g) => g === 30 * SEC))
}

// --- an idle page left on screen ----------------------------------------------------------
{
  const p = page()
  p.until(2 * HOUR)
  const first = p.between(0, HOUR)
  const second = p.between(HOUR, 2 * HOUR)
  ok('idle page keeps the 30s cadence for its first 2 minutes', first.slice(0, 3).join() === '30000,60000,90000')
  ok('then backs off: 14 refreshes in the first idle hour (was 120)', first.length === 14)
  ok('and 12 an hour after that (was 120)', second.length === 12)
  ok('idle refreshes are 5 minutes apart', p.gaps(second).every((g) => g === 5 * MIN))
}

// --- hidden: never, same as before --------------------------------------------------------
{
  const p = page({ visible: false })
  p.until(HOUR)
  ok('a hidden page never refreshes (an hour hidden, 0 refreshes)', p.refreshes.length === 0)
  ok('a return event while still hidden does nothing', !p.s.returned() && p.refreshes.length === 0)
}

// --- coming back ----------------------------------------------------------------------------
{
  const p = page({ visible: false })
  p.until(10 * MIN + 7 * SEC)
  p.show(true)
  ok('coming back after 10 minutes refreshes at once', p.s.returned() && p.refreshes[0] === 10 * MIN + 7 * SEC)
  ok('visibilitychange + focus on the same return refresh only once', !p.s.returned() && p.refreshes.length === 1)
  p.until(12 * MIN + 30 * SEC)
  // The return at 10:07 counts as activity, so the page is back on the 30s cadence — the 10:30
  // tick is only 23s after the return refresh and skips — until it has sat 2 minutes again.
  ok('…and the return counts as activity: back on the 30s cadence', p.between(10 * MIN + 7 * SEC, 12 * MIN + 30 * SEC).join() === [11, 11.5, 12].map((m) => m * MIN).join())
}
{
  const p = page()
  p.until(10 * SEC)
  p.show(false)
  p.until(20 * SEC)
  p.show(true)
  ok('a quick tab flip does not refresh (last one was under 30s ago)', !p.s.returned() && p.refreshes.length === 0)
}

// --- input wakes an idle page up ------------------------------------------------------------
{
  const p = page()
  p.until(10 * MIN + 5 * SEC) // idle since 0; last refresh at 6:30
  const before = p.refreshes.length
  p.s.activity()
  p.until(10 * MIN + 30 * SEC)
  ok('input on an idle page refreshes on the very next tick', p.refreshes.length === before + 1 && p.refreshes.at(-1) === 10 * MIN + 30 * SEC)
}

// --- fresh data from elsewhere restarts the clock ---------------------------------------------
{
  const p = page()
  p.until(25 * SEC)
  p.s.activity()
  p.s.fresh() // a navigation landed at 0:25
  p.until(59 * SEC)
  ok('a navigation restarts the clock (no refresh 5s after it lands)', p.refreshes.length === 0)
  p.until(60 * SEC)
  ok('…and the next tick after 30s does refresh', p.refreshes.join() === String(60 * SEC))
}

// --- timer drift must not halve the cadence --------------------------------------------------
{
  // Odd ticks run 5ms late, so the next on-time tick is 29,995ms after the refresh.
  const p = page({ lateMs: (k) => (k % 2 ? 5 : 0) })
  for (let at = 10 * SEC; at <= 5 * MIN; at += 10 * SEC) {
    p.until(at)
    p.s.activity()
  }
  ok('late timer ticks still refresh every tick (10 in 5 min, not 5)', p.between(0, 5 * MIN).length === 10)
}

// --- what it buys, in the units the bill uses ---------------------------------------------------
{
  const p = page()
  p.until(2 * HOUR)
  const perIdleHour = p.between(HOUR, 2 * HOUR).length
  const REQUESTS_PER_REFRESH = 11 // trainer Workouts/Today: 1 render + 10 visible-link prefetches
  console.log(
    `\nidle visible tab: ${perIdleHour} refreshes/h (was 120) → ` +
      `${perIdleHour * REQUESTS_PER_REFRESH} requests/h (was ${120 * REQUESTS_PER_REFRESH}), ` +
      `${perIdleHour * REQUESTS_PER_REFRESH * 2} function invocations/h (was ${120 * REQUESTS_PER_REFRESH * 2})`,
  )
}

console.log(`\n${pass} passed, ${fail} failed`)
if (fail) process.exit(1)
