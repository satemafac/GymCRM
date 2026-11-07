// The trainer's calendar (O19, lib/calendar.ts) — pure unit tests, under TZ=UTC (the npm script
// sets it), the production condition: every session must land in its own day's column at its own
// minute on the studio's clock, whatever the server's clock says.
import {
  addDays,
  assignLanes,
  clockText,
  hourBounds,
  placeWeek,
  slotAt,
  studioParts,
  weekDays,
  weekRange,
  weekStartOf,
  weekText,
  type CalendarItem,
} from '../src/lib/calendar'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

ok('this runs in UTC, as production does', new Date(2026, 0, 1).getTimezoneOffset() === 0)

// ---- weeks ---------------------------------------------------------------------------------
ok('a Thursday is in the week of its Monday', weekStartOf('2026-11-12') === '2026-11-09')
ok('…a Sunday too (weeks run Monday to Sunday)', weekStartOf('2026-11-15') === '2026-11-09')
ok('…and a Monday is its own', weekStartOf('2026-11-09') === '2026-11-09')
ok('seven days, across a month end', weekDays('2026-10-26').join(',') === '2026-10-26,2026-10-27,2026-10-28,2026-10-29,2026-10-30,2026-10-31,2026-11-01')
ok('adding days crosses a year', addDays('2026-12-30', 3) === '2027-01-02')
const dst = weekRange('2026-10-26')
ok(
  'the week the clocks go back runs from midnight to midnight on the studio clock — 169 hours',
  dst.fromIso === '2026-10-26T04:00:00.000Z' && dst.toIso === '2026-11-02T05:00:00.000Z',
)
ok('a heading for a week inside a month', weekText('2026-11-09') === 'Nov 9 – 15, 2026')
ok('…and across one', weekText('2026-10-26') === 'Oct 26 – Nov 1, 2026')

// ---- the studio's clock -------------------------------------------------------------------
const evening = studioParts('2026-11-06T00:30:00Z')
ok('7:30 PM Thursday at the studio is Thursday, though UTC says Friday', evening.day === '2026-11-05' && evening.minutes === 19 * 60 + 30)
ok('clock text: midnight, noon, evening', clockText(0) === '12:00 AM' && clockText(720) === '12:00 PM' && clockText(18 * 60 + 30) === '6:30 PM')

// ---- lanes ---------------------------------------------------------------------------------
const lanes = assignLanes([
  { id: 'a', startMin: 18 * 60, endMin: 19 * 60 },
  { id: 'b', startMin: 18 * 60 + 30, endMin: 19 * 60 + 30 },
  { id: 'c', startMin: 19 * 60, endMin: 20 * 60 },
  { id: 'd', startMin: 21 * 60, endMin: 22 * 60 },
])
const lane = (id: string) => lanes.find((l) => l.id === id)!
ok('two sessions that overlap sit side by side', lane('a').lane === 0 && lane('b').lane === 1 && lane('a').lanes === 2)
ok('one starting as another ends takes the freed lane', lane('c').lane === 0 && lane('c').lanes === 2)
ok('one on its own has the whole width', lane('d').lane === 0 && lane('d').lanes === 1)

// ---- placing a week -----------------------------------------------------------------------
const days = weekDays('2026-11-02')
const session = (id: string, startsAt: string, endsAt: string): CalendarItem => ({
  kind: 'session',
  id,
  startsAt,
  endsAt,
  status: 'confirmed',
  clientId: 'c',
  clientName: 'Sam',
  locationName: null,
  weekly: false,
})
const placed = placeWeek(
  [
    session('evening', '2026-11-06T00:30:00Z', '2026-11-06T01:30:00Z'), // Thu 7:30–8:30 PM EST
    session('late', '2026-11-07T04:30:00Z', '2026-11-07T05:30:00Z'), // Fri 11:30 PM – Sat 12:30 AM
    session('early', '2026-11-03T10:00:00Z', '2026-11-03T11:00:00Z'), // Tue 5:00–6:00 AM
    session('next week', '2026-11-10T23:00:00Z', '2026-11-11T00:00:00Z'),
    { kind: 'timeoff', id: 'off', startsAt: '2026-11-04T17:00:00Z', endsAt: '2026-11-04T19:00:00Z', reason: 'Dentist' },
  ],
  days,
)
const evePlaced = placed['2026-11-05'].find((p) => p.id === 'evening')
ok('a 7:30 PM session is in Thursday\'s column at 7:30, on a UTC server', !!evePlaced && evePlaced.startMin === 19 * 60 + 30 && evePlaced.endMin === 20 * 60 + 30)
ok('…reading "7:30 PM – 8:30 PM"', evePlaced?.timeText === '7:30 PM – 8:30 PM')
const late = placed['2026-11-06'].find((p) => p.id === 'late')
ok('one running past midnight is drawn to the end of its own day', !!late && late.endMin === 24 * 60 && placed['2026-11-07'].length === 0)
ok('time off is placed like a session', placed['2026-11-04'].some((p) => p.id === 'off' && p.startMin === 12 * 60))
ok('a session outside the week is not drawn', Object.values(placed).every((l) => l.every((p) => p.id !== 'next week')))
const bounds = hourBounds(placed)
ok('the grid stretches both ways: back to a 5 AM session, on to one running to midnight', bounds.startHour === 5 && bounds.endHour === 24)
ok('an empty week shows 6 AM to 9 PM', JSON.stringify(hourBounds({})) === JSON.stringify({ startHour: 6, endHour: 21 }))

// ---- booking from an empty slot -----------------------------------------------------------
ok('a click at 6:47 PM books the 6:30 slot', slotAt('2026-11-09', 18 * 60 + 47) === '2026-11-09T18:30')
ok('…never past the last slot of the day', slotAt('2026-11-09', 24 * 60 + 10) === '2026-11-09T23:30')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
