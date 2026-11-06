// A typed time means studio time, on any server (lib/studio-time.ts) — pure unit tests, plus a
// static check of the server actions.
//
// Run under TZ=UTC (the npm script sets it): that is what Vercel runs in, and the condition no
// laptop in Eastern time reproduces. Until 2026-10-14 every session the trainer booked was
// stored four hours early on production — `new Date("2026-10-20T18:00")` is 6 PM UTC there —
// while local dev, on a Mac in Eastern time, kept getting it right.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addWallClockMinutes, studioTimeToIso } from '../src/lib/studio-time'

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

// ---- an end time worked out from a typed start (the forms do this in the browser) --------
ok('an hour after 5:30 PM is 6:30 PM, on the clock face', addWallClockMinutes('2026-09-12T17:30', 60) === '2026-09-12T18:30')
ok('it carries into the next day, month and year', addWallClockMinutes('2026-12-31T23:30', 45) === '2027-01-01T00:15')
ok('seconds are allowed and dropped', addWallClockMinutes('2026-10-20T18:00:00', 30) === '2026-10-20T18:30')
ok('nothing typed, or nothing readable, gives nothing', addWallClockMinutes('', 60) === '' && addWallClockMinutes('soon', 60) === '')
const asked = { startsAt: '2026-10-30T18:00', endsAt: addWallClockMinutes('2026-10-30T18:00', 60) }
ok(
  'a 60-minute request reaches the database 60 minutes long',
  Date.parse(studioTimeToIso(asked.endsAt)!) - Date.parse(studioTimeToIso(asked.startsAt)!) === 60 * 60_000,
)

// The browser is in the client's zone, which need not be the studio's: a phone on Pacific time.
// This process is pinned to UTC, so that half runs in a child set to Pacific. If the child cannot
// run at all it is one FAIL that says why, not a crash that hides every assertion after it: a
// cloud session's container crashed here on 2026-10-26 and the report could only say "crashes".
type Pacific = { zone: string; helper: string; theirClockChange: string; oldWay: string }
let pacific: Pacific = { zone: '', helper: '', theirClockChange: '', oldWay: '' }
try {
  const out = execFileSync(
    process.execPath,
    [
      ...process.execArgv,
      '--input-type=module',
      '-e',
      `import { addWallClockMinutes } from ${JSON.stringify(join(__dirname, '..', 'src', 'lib', 'studio-time.ts'))}
       console.log(JSON.stringify({
         zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
         helper: addWallClockMinutes('2026-10-30T18:00', 60),
         theirClockChange: addWallClockMinutes('2026-11-01T01:30', 60),
         oldWay: new Date(new Date('2026-10-30T18:00').getTime() + 60 * 60000).toISOString(),
       }))`,
    ],
    { env: { ...process.env, TZ: 'America/Los_Angeles' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )
  // The last line is the answer; anything before it (a runtime warning) is not.
  pacific = JSON.parse(out.trim().split('\n').pop() ?? '{}') as Pacific
} catch (e) {
  const err = e as { stderr?: string | Buffer; message?: string }
  const why = String(err.stderr ?? err.message ?? e).trim().split('\n').slice(0, 3).join(' | ')
  ok(`the Pacific-time child runs at all — ${why}`, false)
}
ok('the browser half runs on a phone set to Pacific time', pacific.zone === 'America/Los_Angeles')
ok(
  'where the old request form asked for 6 to 10 PM, not 6 to 7',
  Date.parse(pacific.oldWay) - Date.parse(studioTimeToIso('2026-10-30T18:00')!) === 4 * 60 * 60_000,
)
ok('and the clock-face end is the same on that phone as anywhere', pacific.helper === '2026-10-30T19:00')
// Reading it in the phone's own zone and back agrees on every night but the one its clocks
// change, so only this case tells a clock-face sum from a local-time one.
ok("even on the night that phone's clocks go back", pacific.theirClockChange === '2026-11-01T02:30')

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

// The browser half of the same rule: a form with a typed time works nothing out with Date,
// which would read it in the phone's zone (the request form's end time did, until 2026-10-25).
const src = join(__dirname, '..', 'src')
const typedTimeForms: string[] = []
const formOffenders: string[] = []
for (const file of (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx'))) {
  const source = readFileSync(join(src, file), 'utf8')
  if (!source.includes('datetime-local')) continue
  typedTimeForms.push(file)
  source.split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line)) return
    if (/new Date\(/.test(line)) formOffenders.push(`${file}:${i + 1}`)
  })
}
ok(`the scan found the forms with a typed time (${typedTimeForms.length})`, typedTimeForms.length >= 2)
ok(
  `none of them uses new Date()${formOffenders.length ? ` — ${formOffenders.join(', ')}` : ''}`,
  formOffenders.length === 0,
)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
