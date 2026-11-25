// Programs ending (O26, 20261124000001) — pure. Runs under a far-off TZ (package.json) to prove a
// studio date never shifts with the machine's clock.
//
// What must hold:
//   * a date is a calendar day: days between them, and "Mon, Nov 30", are the same anywhere;
//   * Today's words: in N days / tomorrow / today / ran out;
//   * the notice: short title for a lock screen, the block's name in the body;
//   * the app's windows are the SQL's, the cron is daily and locked, push says it covers this.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NOTICE_DAYS, RAN_OUT_DAYS, dayText, daysBetween, endingPhrase, programEndingNotice } from '../src/lib/program-refresh'

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean, got?: unknown) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : `   got: ${JSON.stringify(got)}`}`)
}
const root = join(__dirname, '..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')

ok(`(running under TZ=${process.env.TZ ?? 'unset'})`, !!process.env.TZ && process.env.TZ !== 'UTC')
ok('days between two dates', daysBetween('2026-11-24', '2026-11-30') === 6 && daysBetween('2026-11-30', '2026-11-24') === -6)
ok('across the clock change, a day is a day', daysBetween('2026-10-31', '2026-11-02') === 2 && daysBetween('2027-03-13', '2027-03-15') === 2)
ok('across months and years', daysBetween('2026-12-30', '2027-01-02') === 3)
ok('"Mon, Nov 30" is Nov 30 here too', dayText('2026-11-30') === 'Mon, Nov 30', dayText('2026-11-30'))
ok('and New Year’s Day stays in its year', dayText('2027-01-01') === 'Fri, Jan 1', dayText('2027-01-01'))

const t = '2026-11-24'
const six = endingPhrase('2026-11-30', t)
ok('6 days out: "ends Mon, Nov 30 (in 6 days)", soon', six.phrase === 'ends Mon, Nov 30 (in 6 days)' && six.soon && !six.overdue, six)
ok('tomorrow and today', endingPhrase('2026-11-25', t).phrase === 'ends tomorrow' && endingPhrase(t, t).phrase === 'ends today')
const gone = endingPhrase('2026-11-14', t)
ok('ran out 10 days ago, overdue', gone.phrase === 'ran out Sat, Nov 14 (10 days ago)' && gone.overdue, gone)
ok('yesterday', endingPhrase('2026-11-23', t).phrase === 'ran out yesterday' && endingPhrase('2026-11-23', t).overdue)

const n = programEndingNotice('Sam Smith', '12-Week Strength', '2026-11-30', t)
ok('the notice: who and when in the title', n.title === 'Sam Smith: program ends Mon, Nov 30', n.title)
ok('the block and what to do in the body', n.body === '12-Week Strength. Time to plan their next block.', n.body)
ok('ending today or tomorrow says so', programEndingNotice('Sam', 'X', t, t).title === 'Sam: program ends today'
  && programEndingNotice('Sam', 'X', '2026-11-25', t).title === 'Sam: program ends tomorrow')

const sql = read('supabase/migrations/20261124000001_programs_ending.sql')
ok(`the heads-up window (${NOTICE_DAYS} days) is the SQL's, in both functions`,
  NOTICE_DAYS === 7 && (sql.match(/_today \+ 7/g) ?? []).length === 2, (sql.match(/_today \+ 7/g) ?? []).length)
ok(`Today keeps a block ${RAN_OUT_DAYS} days after it ran out, as the SQL does`, RAN_OUT_DAYS === 14 && /_today - 14/.test(sql))
ok('a block ends on the last day of its last week, in both functions',
  (sql.match(/start_on \+ cp\.weeks \* 7 - 1/g) ?? []).length === 2)
ok('the claim is the service role’s alone', /revoke execute on function public\.claim_programs_ending\(uuid\) from public, anon, authenticated;/.test(sql)
  && /grant execute on function public\.claim_programs_ending\(uuid\) to service_role;/.test(sql))
const crons = JSON.parse(read('vercel.json')).crons as { path: string; schedule: string }[]
ok('the cron runs once a day', crons.some((c) => c.path === '/api/cron/program-refresh' && /^0 \d+ \* \* \*$/.test(c.schedule)))
ok('and fails closed without its secret', /if \(!secret \|\| request\.headers\.get\('authorization'\) !== `Bearer \$\{secret\}`\)/.test(read('src/app/api/cron/program-refresh/route.ts')))
ok('the trainer’s push settings say it covers this', /program runs out/.test(read('src/components/notifications/push-toggle.tsx')))
ok('the notice is the type the migration adds', /type: 'program_ending'/.test(read('src/lib/notifications.ts')) && /add value if not exists 'program_ending'/.test(sql))

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
