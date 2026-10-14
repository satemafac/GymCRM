// A typed time means studio time, on any server (lib/studio-time.ts) — pure unit tests, plus a
// static check of the server actions.
//
// Run under TZ=UTC (the npm script sets it): that is what Vercel runs in, and the condition no
// laptop in Eastern time reproduces. Until 2026-10-14 every session the trainer booked was
// stored four hours early on production — `new Date("2026-10-20T18:00")` is 6 PM UTC there —
// while local dev, on a Mac in Eastern time, kept getting it right.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { studioTimeToIso } from '../src/lib/studio-time'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

// ---- the production condition ------------------------------------------------------------
ok('this runs in UTC, as production does', new Date(2026, 0, 1).getTimezoneOffset() === 0)
ok(
  'where reading a typed time with new Date() really is four hours early',
  new Date('2026-10-20T18:00').toISOString() === '2026-10-20T18:00:00.000Z',
)

// ---- typed (wall-clock) times ------------------------------------------------------------
ok('6 PM in October is 22:00 UTC (Eastern daylight time)', studioTimeToIso('2026-10-20T18:00') === '2026-10-20T22:00:00.000Z')
ok('6 PM after the clocks go back is 23:00 UTC (Eastern standard time)', studioTimeToIso('2026-11-03T18:00') === '2026-11-03T23:00:00.000Z')
ok('6 PM after they go forward again is 22:00 UTC', studioTimeToIso('2027-03-16T18:00') === '2027-03-16T22:00:00.000Z')
ok('seconds are allowed and change nothing', studioTimeToIso('2026-10-20T18:00:00') === '2026-10-20T22:00:00.000Z')
ok('surrounding spaces are ignored', studioTimeToIso('  2026-10-20T18:00 ') === '2026-10-20T22:00:00.000Z')
const repeated = studioTimeToIso('2026-11-01T01:30')
ok(
  '1:30 AM on the night the clocks go back (it happens twice) is one of its two instants',
  repeated === '2026-11-01T05:30:00.000Z' || repeated === '2026-11-01T06:30:00.000Z',
)
const skipped = studioTimeToIso('2026-03-08T02:30')
ok(
  '2:30 AM on the night they go forward (it never happens) still lands within the hour',
  !!skipped && skipped >= '2026-03-08T06:30:00.000Z' && skipped <= '2026-03-08T07:30:00.000Z',
)
ok('another zone can be asked for', studioTimeToIso('2026-10-20T18:00', 'America/Los_Angeles') === '2026-10-21T01:00:00.000Z')

// ---- times that already say their zone (the slot picker's) --------------------------------
ok('an ISO instant passes straight through', studioTimeToIso('2026-10-20T22:00:00.000Z') === '2026-10-20T22:00:00.000Z')
ok('so does one with an offset', studioTimeToIso('2026-10-20T18:00-04:00') === '2026-10-20T22:00:00.000Z')

// ---- nonsense is refused, not stored as "Invalid Date" ------------------------------------
ok('an empty value is refused', studioTimeToIso('') === null)
ok('words are refused', studioTimeToIso('tomorrow at six') === null)
ok('a date with no time is refused', studioTimeToIso('2026-10-20') === null)
ok('February 31st is refused rather than rolled into March', studioTimeToIso('2026-02-31T10:00') === null)
ok('hour 25 is refused', studioTimeToIso('2026-10-20T25:00') === null)

// ---- no server action reads a posted time any other way ----------------------------------
// The helper is only right if it is used. A form's times reach actions as `parsed.data.…`,
// `formData.get(…)` or a slot's `.startsAt` / `.endsAt`; none of those may go into new Date().
const dir = join(__dirname, '..', 'src', 'app', 'actions')
const offenders: string[] = []
for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
  readFileSync(join(dir, file), 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (/^\s*\/\//.test(line)) return
      if (/new Date\(\s*(String\()?\s*(parsed\.data\b|formData\b|[\w.]*\.(startsAt|endsAt)\b)/.test(line)) {
        offenders.push(`${file}:${i + 1}`)
      }
    })
}
ok(
  `no server action parses a posted time with new Date()${offenders.length ? ` — ${offenders.join(', ')}` : ''}`,
  offenders.length === 0,
)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
