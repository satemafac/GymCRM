// Unit-tests the per-exercise metric math behind the exercise detail page.
//
// Pure functions, no database — these are the numbers a client reads as "am I getting
// stronger", so the edge cases matter more than the happy path: a bodyweight session has
// no weight to chart (null, not 0, or the line draws a cliff that never happened), and the
// very first session is never a personal record.
import { metricValue, buildSeries, summarise, type Session } from '@/lib/exercise-stats'

let pass = 0, fail = 0
const ok = (label: string, cond: boolean, got?: unknown) => {
  if (cond) { pass++; console.log('PASS ', label) }
  else { fail++; console.log('FAIL ', label, ' got:', got) }
}

// 3 sets: 100kg x5, 100kg x5, 90kg x8
const sets = [
  { weightKg: 100, reps: 5 },
  { weightKg: 100, reps: 5 },
  { weightKg: 90, reps: 8 },
]
ok('heaviest weight = 100', metricValue(sets, 'heaviest_weight') === 100, metricValue(sets,'heaviest_weight'))
ok('total reps = 18', metricValue(sets, 'total_reps') === 18, metricValue(sets,'total_reps'))
ok('session volume = 1720', metricValue(sets, 'session_volume') === 100*5+100*5+90*8, metricValue(sets,'session_volume'))
ok('best set volume = 720', metricValue(sets, 'best_set_volume') === 720, metricValue(sets,'best_set_volume'))
// Epley: 100*(1+5/30)=116.67 ; 90*(1+8/30)=114 -> max 116.67
const orm = metricValue(sets, 'one_rep_max')!
ok('one rep max ≈ 116.67', Math.abs(orm - 116.6667) < 0.01, orm)

// bodyweight-only session has no weight to chart
const bw = [{ weightKg: null, reps: 12 }, { weightKg: null, reps: 10 }]
ok('bodyweight: heaviest = null', metricValue(bw, 'heaviest_weight') === null)
ok('bodyweight: volume = null', metricValue(bw, 'session_volume') === null)
ok('bodyweight: total reps = 22', metricValue(bw, 'total_reps') === 22)
ok('empty session -> null', metricValue([], 'total_reps') === null)

// single rep should not be inflated by Epley
ok('1-rep 1RM = the weight', metricValue([{weightKg: 140, reps: 1}], 'one_rep_max') === 140)

// PR detection
const s = (day: string, w: number): Session => ({ day, performedAt: day + 'T12:00:00Z', sets: [{ weightKg: w, reps: 5 }] })
const series = buildSeries([s('2026-01-01', 100), s('2026-01-08', 100), s('2026-01-15', 110), s('2026-01-22', 105)], 'heaviest_weight')
ok('series length 4', series.length === 4, series.length)
ok('first session is never a PR', series[0].isPr === false)
ok('equalling a best is not a PR', series[1].isPr === false)
ok('beating the best IS a PR', series[2].isPr === true)
ok('regression is not a PR', series[3].isPr === false)

// sessions the metric cannot measure drop out of the series entirely (no phantom zeros)
const mixed = buildSeries([s('2026-01-01', 100), { day:'2026-01-02', performedAt:'x', sets: bw }], 'heaviest_weight')
ok('unmeasurable session omitted, not zeroed', mixed.length === 1, mixed.length)

const sum = summarise([s('2026-01-01', 100), s('2026-01-15', 110)])
ok('summary session count', sum.sessionCount === 2)
ok('summary total sets', sum.totalSets === 2)
ok('summary best heaviest = 110', sum.bests.heaviest_weight === 110, sum.bests.heaviest_weight)
ok('summary best on empty metric', summarise([{day:'d',performedAt:'x',sets:bw}]).bests.heaviest_weight === null)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
