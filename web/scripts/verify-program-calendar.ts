// Calendar programs — the pure half (lib/program-calendar.ts): dates, progress and the grid.
// The database half is verify-program-calendar.mjs.
import { readFileSync } from 'node:fs'
import { groupCalendar, weekOfProgram, type CalendarItem } from '../src/lib/client-calendar'
import {
  addDays,
  nextMonday,
  programDate,
  programProgress,
  scheduleGrid,
  weekdayName,
  weekdayOf,
} from '../src/lib/program-calendar'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

// ---- dates -------------------------------------------------------------------------
const START = '2026-10-12' // a Monday
ok('day 1 of week 1 is the start date', programDate(START, 1, 1) === START)
ok('day 4 of week 1 is three days later', programDate(START, 1, 4) === '2026-10-15')
ok('day 1 of week 2 is a week later', programDate(START, 2, 1) === '2026-10-19')
ok('week 12, day 7 is the last day of a 12-week program', programDate(START, 12, 7) === '2027-01-03')
ok('a start on a Wednesday makes day 1 a Wednesday', weekdayOf(programDate('2026-10-14', 1, 1)) === 'Wed')
ok('and says so in full in a sentence', weekdayName('2026-10-14') === 'Wednesday')
ok('dates cross a month and a year cleanly', addDays('2026-12-30', 3) === '2027-01-02')
ok('dates cross the end of daylight saving without slipping a day', addDays('2026-11-01', 1) === '2026-11-02')

// The SQL that dates a client's workouts must be the same rule.
const sql = readFileSync(`${import.meta.dirname}/../supabase/migrations/20261012000001_calendar_programs.sql`, 'utf8')
ok(
  'assign_program dates workouts by the same rule',
  sql.includes('_start + ((r.week - 1) * 7 + (r.day - 1))'),
)

// ---- progress ----------------------------------------------------------------------------
ok('before the start: upcoming, with days to go', JSON.stringify(programProgress(START, '2026-10-09', 4)) === '{"state":"upcoming","startsIn":3}')
ok('on the start date: week 1', JSON.stringify(programProgress(START, START, 4)) === '{"state":"running","week":1}')
ok('day 7 is still week 1', JSON.stringify(programProgress(START, '2026-10-18', 4)) === '{"state":"running","week":1}')
ok('day 8 is week 2', JSON.stringify(programProgress(START, '2026-10-19', 4)) === '{"state":"running","week":2}')
ok('the last day of the last week is still running', JSON.stringify(programProgress(START, '2026-11-08', 4)) === '{"state":"running","week":4}')
ok('the day after is finished', programProgress(START, '2026-11-09', 4).state === 'finished')

// ---- the default start -------------------------------------------------------------------
ok('from a Monday, the next Monday is today', nextMonday('2026-10-12') === '2026-10-12')
ok('from a Tuesday, it is six days on', nextMonday('2026-10-13') === '2026-10-19')
ok('from a Sunday, it is tomorrow', nextMonday('2026-10-18') === '2026-10-19')

// ---- the grid ----------------------------------------------------------------------------------
const grid = scheduleGrid(
  [
    { id: 'b', week: 1, day: 1, position: 1 },
    { id: 'a', week: 1, day: 1, position: 0 },
    { id: 'c', week: 2, day: 4, position: 0 },
  ],
  3,
)
ok('every week is drawn, including an empty one', grid.length === 3 && grid[2].days.every((d) => d.workouts.length === 0))
ok('every week has all seven days, rest days included', grid.every((w) => w.days.length === 7))
ok('a day’s workouts are in their order', grid[0].days[0].workouts.map((w) => w.id).join() === 'a,b')
ok('a workout lands on its own week and day', grid[1].days[3].workouts[0]?.id === 'c')

// ---- the client's calendar ----------------------------------------------------------------------
// A 12-week program must not bury this week under week 12 (the old list was newest-date first).
const TODAY = '2026-10-14'
const item = (id: string, scheduledOn: string | null, extra: Partial<CalendarItem> = {}): CalendarItem => ({
  id,
  title: id,
  scheduledOn,
  status: 'assigned',
  itemCount: 3,
  createdAt: '2026-10-01T00:00:00Z',
  program: null,
  ...extra,
})
const cal = groupCalendar(
  [
    item('week12', '2027-01-03'),
    item('tomorrow', '2026-10-15'),
    item('today', TODAY),
    item('day13', '2026-10-27'),
    item('day14', '2026-10-28'),
    item('yesterday', '2026-10-13', { status: 'completed' }),
    item('lastMonth', '2026-09-14'),
    item('tooOld', '2026-09-13'),
    item('undatedB', null, { createdAt: '2026-10-05T00:00:00Z' }),
    item('undatedA', null, { createdAt: '2026-10-02T00:00:00Z' }),
  ],
  TODAY,
)
const ids = (xs: CalendarItem[]) => xs.map((x) => x.id).join(',')
ok('today is its own group', ids(cal.today) === 'today')
ok('the next two weeks run soonest first', ids(cal.comingUp) === 'tomorrow,day13')
ok('from day 14 on is later — week 12 is folded away, not on top', ids(cal.later) === 'day14,week12')
ok('the last 30 days are kept, most recent first', ids(cal.earlier) === 'yesterday,lastMonth')
ok('anything older is not shown', !JSON.stringify(cal).includes('tooOld'))
ok('undated workouts keep the order they were given', ids(cal.undated) === 'undatedA,undatedB')
ok('a program workout knows its week: day 8 is week 2', weekOfProgram('2026-10-12', '2026-10-19') === 2)
ok('and day 7 is still week 1', weekOfProgram('2026-10-12', '2026-10-18') === 1)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
