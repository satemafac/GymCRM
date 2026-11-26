// Progress reports for online clients (O31, 20261126000001) — pure. Runs under a far-off TZ
// (package.json) to prove a studio date never shifts with the machine's clock.
//
// What must hold:
//   * the period is whole calendar months ending today, and reads "Aug – Nov 2026";
//   * strength reads as he asked — "135 → 200 lb", "+65 lb (+48%)", the climb month by month — in
//     pounds to the half, from the kilograms the app stores;
//   * consistency and measurement wording; a date-only value is the day it says, never the day before;
//   * the app's windows, lift count and Epley are the SQL's; the action file exports only actions.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ACTIVE_DAYS,
  DEFAULT_MONTHS,
  REPORT_EVERY_DAYS,
  dateText,
  lb,
  liftSummary,
  measureText,
  periodFor,
  periodLabel,
  readReportData,
  reportNotice,
  workoutsText,
} from '../src/lib/progress-report'
import { lbToKg } from '../src/lib/units'

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean, got?: unknown) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : `   got: ${JSON.stringify(got)}`}`)
}
const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

ok(`(running under TZ=${process.env.TZ ?? 'unset'})`, !!process.env.TZ && process.env.TZ !== 'UTC')

// ---- the period ----------------------------------------------------------------------------------
ok('4 months on Nov 26 is Aug 1 – Nov 26', JSON.stringify(periodFor('2026-11-26', 4)) === JSON.stringify({ from: '2026-08-01', to: '2026-11-26' }), periodFor('2026-11-26', 4))
ok('12 months crosses the year', periodFor('2026-11-26', 12).from === '2025-12-01')
ok('3 months in February reaches back to December', periodFor('2027-02-10', 3).from === '2026-12-01')
ok('the default is 4 months, "every 3–4 months"', DEFAULT_MONTHS === 4)
ok('"Aug – Nov 2026"', periodLabel('2026-08-01', '2026-11-26') === 'Aug – Nov 2026', periodLabel('2026-08-01', '2026-11-26'))
ok('"Nov 2026 – Feb 2027" across the year, "Nov 2026" in one month',
  periodLabel('2026-11-01', '2027-02-10') === 'Nov 2026 – Feb 2027' && periodLabel('2026-11-01', '2026-11-26') === 'Nov 2026')
ok('a date-only value is the day it says: "Aug 2"', dateText('2026-08-02') === 'Aug 2' && dateText('2027-01-01') === 'Jan 1', dateText('2026-08-02'))

// ---- strength, as he asked -------------------------------------------------------------------------
ok('pounds to the half, through the kilograms the app stores', lb(lbToKg(142.5)) === 142.5 && lb(lbToKg(135)) === 135 && lb(lbToKg(200)) === 200,
  [lb(lbToKg(142.5)), lb(lbToKg(135)), lb(lbToKg(200))])
const bench = readReportData({
  workouts: { completed: '24', scheduled: '26' },
  lifts: [{ exercise_id: 'x', name: 'Barbell bench press', sessions: 12, months: [
    { month: '2026-09', best_kg: String(lbToKg(135)), e1rm_kg: String(lbToKg(157.5)) },
    { month: '2026-10', best_kg: lbToKg(155), e1rm_kg: lbToKg(180) },
    { month: '2026-11', best_kg: lbToKg(200), e1rm_kg: lbToKg(233) },
  ] }],
  measures: [{ prompt: 'Body weight (lb)', first: '186', first_on: '2026-09-07', last: 182.6, last_on: '2026-11-20', answers: 3 }],
})
const s = liftSummary(bench.lifts[0])!
ok('"135 → 200 lb"', s.startLb === 135 && s.endLb === 200, [s.startLb, s.endLb])
ok('"+65 lb (+48%)", and it reads as a gain', s.change === '+65 lb (+48%)' && s.up, s.change)
ok('the climb: "Sep 135 → Oct 155 → Nov 200"', s.climb === 'Sep 135 → Oct 155 → Nov 200', s.climb)
ok('and the estimated max: "Est. max 158 → 233 lb"', s.estimated === 'Est. max 158 → 233 lb', s.estimated)
const down = liftSummary({ exerciseId: 'y', name: 'Squat', sessions: 3, months: [
  { month: '2026-10', bestKg: lbToKg(205), e1rmKg: lbToKg(230) }, { month: '2026-11', bestKg: lbToKg(195), e1rmKg: lbToKg(220) }] })!
ok('a drop says so: "−10 lb (−5%)", not a gain', down.change === '−10 lb (−5%)' && !down.up, down.change)
const flat = liftSummary({ exerciseId: 'z', name: 'Row', sessions: 2, months: [
  { month: '2026-10', bestKg: lbToKg(95), e1rmKg: lbToKg(110) }, { month: '2026-11', bestKg: lbToKg(95), e1rmKg: lbToKg(112) }] })!
ok('no change: "Same weight"', flat.change === 'Same weight' && !flat.up, flat.change)
ok('a half-pound step stays a half', liftSummary({ exerciseId: 'h', name: 'OHP', sessions: 2, months: [
  { month: '2026-10', bestKg: lbToKg(92.5), e1rmKg: lbToKg(100) }, { month: '2026-11', bestKg: lbToKg(97.5), e1rmKg: lbToKg(105) }] })!.change === '+5 lb (+5%)')
ok('a lift with no months is left out', liftSummary({ exerciseId: 'n', name: 'None', sessions: 0, months: [] }) === null)

// ---- consistency and measurements --------------------------------------------------------------------
ok('the numbers arrive typed, even as strings', bench.workouts.completed === 24 && bench.measures[0].first === 186)
ok('"24 of 26 scheduled workouts (92%)"', workoutsText(bench.workouts) === '24 of 26 scheduled workouts (92%)', workoutsText(bench.workouts))
ok('unscheduled ones count too; nothing reads plainly', workoutsText({ completed: 5, scheduled: 0 }) === '5 workouts'
  && workoutsText({ completed: 0, scheduled: 0 }) === 'No workouts logged yet' && workoutsText({ completed: 30, scheduled: 26 }).endsWith('(100%)'))
ok('a measurement, first against latest: "186 → 182.6 (−3.4)"', measureText(bench.measures[0]) === '186 → 182.6 (−3.4)', measureText(bench.measures[0]))
ok('one answer is just its value', measureText({ prompt: 'Waist', first: 34, firstOn: '2026-11-01', last: 34, lastOn: '2026-11-01', answers: 1 }) === '34')

// ---- the notice ------------------------------------------------------------------------------------
ok('the client’s notice: short title, studio and period in the body',
  JSON.stringify(reportNotice('Aug – Nov 2026', 'Untapped Potential')) === JSON.stringify({ title: 'Your progress report', body: 'Untapped Potential: Aug – Nov 2026. Tap to see your progress.' }))
ok('a family member’s, by name', reportNotice('Aug – Nov 2026', 'UP', 'Sam').title === "Sam's progress report")

// ---- the app and the SQL agree ---------------------------------------------------------------------
const sql = read('supabase/migrations/20261126000001_progress_reports.sql')
ok(`due every ${REPORT_EVERY_DAYS} days, for clients active in the last ${ACTIVE_DAYS}`,
  REPORT_EVERY_DAYS === 90 && /<= _today - 90/.test(sql) && ACTIVE_DAYS === 45 && />= _today - 45/.test(sql))
ok('in-person clients are left to the spreadsheet', /p\.client_type is distinct from 'in_person'/.test(sql))
ok('the six lifts trained most', /limit 6/.test(sql))
ok('Epley, as the exercise chart and estimated_maxes compute it',
  /s\.weight_kg \* \(1 \+ s\.reps \/ 30\.0\)/.test(sql) && /weightKg \* \(1 \+ reps \/ 30\)/.test(read('src/lib/exercise-stats.ts')))
ok('the same working sets estimated_maxes trusts: completed, no warm-ups, a weight and a rep',
  /and s\.completed\s+and s\.set_type <> 'warmup'\s+and s\.weight_kg > 0\s+and s\.reps >= 1/.test(sql))
ok('the report never reads the 1000-row cap: one jsonb value', /returns jsonb/.test(sql))
const action = read('src/app/actions/progress-reports.ts')
ok('the action file exports only async functions and a type',
  (action.match(/^export (?!async function|type )/gm) ?? []).length === 0 && /^'use server'/.test(action))
ok('the client’s push settings say they cover reports', /and progress reports\./.test(read('src/components/notifications/push-toggle.tsx')))

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
