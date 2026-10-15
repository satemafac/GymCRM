// The date arithmetic behind credit expiry — pure unit tests, no database.
//
// Two things here are easy to get subtly wrong and impossible to notice for 90 days:
// the fallback chain when a package has no validity of its own, and what "expires Nov 19"
// means in wall-clock terms. Parsing a bare yyyy-mm-dd gives midnight UTC, which is 7pm the
// PREVIOUS evening in America/New_York — the sweep would take a client's sessions a day
// early, and to them it would look like theft rather than a rounding bug.
import {
  DEFAULT_CANCELLATION_WINDOW_HOURS,
  DEFAULT_CREDIT_VALIDITY_DAYS,
  creditDeadlineFrom,
  isLateCancel,
  readPolicies,
} from '../src/lib/policies'
import { daysUntil, endOfDayIso, formatDay } from '../src/lib/utils'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

// --- reading the jsonb policy blob ------------------------------------------------
const empty = readPolicies({})
ok(
  'an empty policy blob falls back to 24h / 90 days',
  empty.cancellationWindowHours === DEFAULT_CANCELLATION_WINDOW_HOURS &&
    empty.creditValidityDays === DEFAULT_CREDIT_VALIDITY_DAYS,
)
ok('a null blob does not throw', readPolicies(null).creditValidityDays === 90)
ok(
  'stored values win over the defaults',
  readPolicies({ cancellation_window_hours: 48, credit_validity_days: 30 })
    .creditValidityDays === 30,
)
ok(
  'a zero cancellation window is honoured, not treated as missing',
  readPolicies({ cancellation_window_hours: 0 }).cancellationWindowHours === 0,
)
ok(
  'garbage falls back rather than producing NaN',
  readPolicies({ credit_validity_days: 'soon' }).creditValidityDays === 90,
)
ok(
  'a negative validity falls back rather than expiring credits in the past',
  readPolicies({ credit_validity_days: -5 }).creditValidityDays === 90,
)
ok(
  'a zero validity falls back too — it would expire every purchase the night it was made',
  readPolicies({ credit_validity_days: 0 }).creditValidityDays === 90,
)

// --- the fallback chain -------------------------------------------------------------
const policies = readPolicies({ credit_validity_days: 60 })
const now = new Date('2026-08-22T15:00:00.000Z')
const tenantDefault = creditDeadlineFrom(now, null, policies)
ok(
  'a package with no validity of its own uses the tenant policy',
  daysUntil(tenantDefault, now.getTime()) === 60,
)
ok(
  'a package validity overrides the tenant policy',
  daysUntil(creditDeadlineFrom(now, 365, policies), now.getTime()) === 365,
)
ok(
  'a zero package validity is ignored in favour of the policy',
  daysUntil(creditDeadlineFrom(now, 0, policies), now.getTime()) === 60,
)
ok(
  'with no policy either, 90 days is the answer',
  daysUntil(creditDeadlineFrom(now, null, readPolicies({})), now.getTime()) === 90,
)

// --- what a chosen date actually means ------------------------------------------------
// November: America/New_York is on EST (UTC-5), so end of the 19th is 04:59:59 on the 20th.
const nov = endOfDayIso('2026-11-19')
ok('a chosen date resolves to the END of that day, not its start', nov > '2026-11-19T12:00:00Z')
ok('end of Nov 19 EST is 04:59:59Z on Nov 20', nov.startsWith('2026-11-20T04:59:59'))
ok(
  'and it still reads back as Nov 19 in the studio zone',
  formatDay(nov) === 'Nov 19',
)

// July: EDT (UTC-4), so the offset must be derived per-date rather than assumed.
const jul = endOfDayIso('2026-07-15')
ok('DST is handled, not hardcoded — end of Jul 15 EDT is 03:59:59Z on Jul 16', jul.startsWith('2026-07-16T03:59:59'))
ok('a summer date also reads back correctly', formatDay(jul) === 'Jul 15')

// The client-facing countdown.
ok('daysUntil rounds up, so a partial day still counts', daysUntil(nov, Date.parse('2026-11-18T23:00:00Z')) === 2)
ok('a passed deadline is negative', daysUntil('2026-01-01T00:00:00Z', Date.parse('2026-08-22T00:00:00Z')) < 0)

// --- when a client's cancel is late -----------------------------------------------------
// The client's Cancel dialog reads this to warn before the credit is lost; cancel_booking is
// what decides, with `now() <= starts_at - window` meaning in time. Each case below is one a
// plausible wrong rule gets wrong: ignoring the window, or `>=` on the line.
const start = '2026-11-20T23:00:00.000Z'
const hoursBefore = (h: number) => Date.parse(start) - h * 3_600_000
ok('25 hours out, with a 24h window: in time', !isLateCancel(start, hoursBefore(25), 24))
ok('23 hours out, with a 24h window: late', isLateCancel(start, hoursBefore(23), 24))
ok('exactly on the line is still in time, as in cancel_booking', !isLateCancel(start, hoursBefore(24), 24))
ok('a longer window makes the same distance late', isLateCancel(start, hoursBefore(30), 48))
ok('a zero window: a minute before the start is in time', !isLateCancel(start, hoursBefore(1 / 60), 0))
ok('a zero window: once it has started, it is late', isLateCancel(start, hoursBefore(-1 / 60), 0))

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
