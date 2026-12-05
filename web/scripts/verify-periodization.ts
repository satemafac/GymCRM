// The progression engine (O9) — pure: his models, held to his own examples (docs/periodization-spec.md
// §2 and his answers in §5.5), and every number it can produce held to what a workout row stores.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { accessoryOf, blockDeloads, buildPlan, MODELS, planDays, planWeeks, splitEvenly, type ModelKey, type Rx } from '../src/lib/periodization'
import { normaliseTempo } from '../src/lib/prescription'

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean, got?: unknown) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : `   got: ${JSON.stringify(got)}`}`)
}
const short = (r: Rx) => `${r.sets}×${r.reps}@${r.intensityPct}`

// ---- Linear: his answer 1 ----------------------------------------------------------------------------
const lin = planWeeks('linear', 12)
ok('linear, 12 weeks: 4 × 10 @ 70% for weeks 1–4', lin.slice(0, 4).every((r) => short(r) === '4×10@70'), lin.slice(0, 4).map(short))
ok('…4 × 6 @ 80% for 5–8, 4 × 3 @ 90% for 9–12', lin.slice(4, 8).every((r) => short(r) === '4×6@80') && lin.slice(8).every((r) => short(r) === '4×3@90'))
ok('volume down as intensity goes up', Number(lin[0].reps) > Number(lin[11].reps) && lin[0].intensityPct < lin[11].intensityPct)
ok('8 weeks split 3, 3, 2', JSON.stringify(splitEvenly(8, 3)) === '[3,3,2]' && planWeeks('linear', 8).filter((r) => r.intensityPct === 90).length === 2)
ok('RPE climbs inside a stage (7 → 8 over weeks 1–4)', lin[0].rpe === 7 && lin[3].rpe === 8, lin.slice(0, 4).map((r) => r.rpe))

// ---- Ranges climb: his answer 5 --------------------------------------------------------------------
const rev = planWeeks('reverse_linear', 12)
ok('reverse linear: reps climb from the high end to the low (6, 5, 5, 4)', rev.slice(0, 4).map((r) => r.reps).join(',') === '6,5,5,4', rev.slice(0, 4).map((r) => r.reps))
ok('…then 4 × 10–8 @ 75%, then 4 × 15–12 @ 65%', rev[4].reps === '10' && rev[4].intensityPct === 75 && rev[8].reps === '15' && rev[11].reps === '12' && rev[11].intensityPct === 65)

// ---- Block: his answers 2 and 3 --------------------------------------------------------------------
const blk = planWeeks('block', 12)
ok('block, 12 weeks: accumulation, a deload every 4th week, max strength, a 2-week peak',
  blk.map((r) => r.phase).join('|') === 'Accumulation|Accumulation|Accumulation|Deload|Accumulation|Accumulation|Max strength|Deload|Max strength|Max strength|Peaking|Peaking',
  blk.map((r) => r.phase))
ok('accumulation climbs 10 → 8 reps and 70 → 75% over its five weeks',
  [0, 1, 2, 4, 5].map((i) => blk[i].reps).join(',') === '10,10,9,9,8' && blk[0].intensityPct === 70 && blk[5].intensityPct === 75, [0, 1, 2, 4, 5].map((i) => short(blk[i])))
ok('max strength climbs 3 → 1 reps and 88 → 95% (his 2026-12-02 answer)', [6, 8, 9].map((i) => short(blk[i])).join(' ') === '4×3@88 4×2@91.5 4×1@95', [6, 8, 9].map((i) => short(blk[i])))
const blk8 = planWeeks('block', 8)
ok('block, 8 weeks (his default): 3 accumulation, the deload in week 4, 2 max strength, 2 peaking',
  blk8.map(short).join(' ') === '4×10@70 4×9@72.5 4×8@75 2×8@64 4×3@88 4×1@95 2×2@92 2×1@96' && blk8[3].deload, blk8.map(short))
ok('a deload is half the sets and 85% of the week before it (4 × 9 @ 72.5% → 2 sets @ 61.5%)',
  blk[3].deload && blk[3].sets === 2 && blk[3].intensityPct === 61.5 && blk[3].rpe === 5, short(blk[3]))
ok('the peak halves the volume and climbs to 96%: 2 × 2 @ 92% → 2 × 1 @ 96%', short(blk[10]) === '2×2@92' && short(blk[11]) === '2×1@96', [short(blk[10]), short(blk[11])])
ok('deloads every 4th week, never in the final peak, none under 8 weeks',
  JSON.stringify(blockDeloads(12)) === '[4,8]' && JSON.stringify(blockDeloads(16)) === '[4,8,12]' && JSON.stringify(blockDeloads(10)) === '[4,8]'
  && JSON.stringify(blockDeloads(7)) === '[]')
ok('accumulation and max strength each get at least 3 weeks at 12', blk.filter((r) => r.phase === 'Accumulation').length >= 3 && blk.filter((r) => r.phase === 'Max strength').length >= 3)

// ---- Triphasic: his answer 6 -----------------------------------------------------------------------
const tri = planWeeks('triphasic', 12)
ok('triphasic, 12 weeks: eccentric 4, isometric 3, concentric 3, then the 2-week peak',
  tri.map((r) => r.phase.replace('Triphasic: ', '')).join('|') === 'eccentric|eccentric|eccentric|eccentric|isometric|isometric|isometric|concentric|concentric|concentric|Peaking|Peaking')
ok('each phase keeps its tempo: 5-0-1-0, 2-4-1-0, 1-0-X-0', tri[0].tempo === '5-0-1-0' && tri[4].tempo === '2-4-1-0' && tri[7].tempo === '1-0-X-0')
ok('eccentric 4 × 4 climbing 78 → 82%', short(tri[0]) === '4×4@78' && short(tri[3]) === '4×4@82')

// ---- Undulating and step ------------------------------------------------------------------------------
const wup = planWeeks('wup', 6)
ok('weekly undulating: volume, moderate, heavy, then +2.5% each round', wup.map(short).join(' ') === '4×10@70 4×6@80 5×3@88 4×10@72.5 4×6@82.5 5×3@90.5', wup.map(short))
const step = planWeeks('step', 8)
ok('step loading: 3 × 8 @ 75 → 4 × 8 @ 77.5 → 4 × 8 @ 80 → deload 2 × 6 @ 65, repeated',
  step.map(short).join(' ') === '3×8@75 4×8@77.5 4×8@80 2×6@65 3×8@75 4×8@77.5 4×8@80 2×6@65' && step[3].deload, step.map(short))
const dup = planDays(4, 3)
ok('daily undulating: hypertrophy, power and strength days', dup[0].map((r) => r.phase).join('|') === 'Hypertrophy day|Power day|Strength day')
ok('…each +2% a week (72 → 78 over 4 weeks), the hypertrophy day climbing 10 → 8 reps',
  dup.map((d) => d[0].intensityPct).join(',') === '72,74,76,78' && dup.map((d) => d[0].reps).join(',') === '10,9,9,8' && dup[3][2].intensityPct === 90, dup.map((d) => short(d[0])))
ok('a fourth training day starts the rotation again', planDays(1, 4)[0][3].phase === 'Hypertrophy day')
ok('the weekly additions stop at 95%: an 18-week undulating program never asks for 100.5%',
  planWeeks('wup', 18).every((r) => r.intensityPct <= 95) && planWeeks('wup', 18)[17].intensityPct === 95
  && planDays(20, 3).every((d) => d.every((r) => r.intensityPct <= 95)), planWeeks('wup', 18).map((r) => r.intensityPct))

// ---- Accessories: his answer 4 ------------------------------------------------------------------------
const acc = accessoryOf(lin[0])
ok('an accessory is 12.5% lighter with 3 more reps: 4 × 10 @ 70% → 4 × 13 @ 61.5%', short(acc) === '4×13@61.5', short(acc))

// ---- the whole plan, and everything it can produce fits a row ----------------------------------------
ok('a plan has a cell per week per training day', buildPlan('block', 12, 3).length === 36 && buildPlan('dup', 6, 2).length === 12)
const keys = MODELS.map((m) => m.key) as ModelKey[]
let all = 0
let bad: unknown = null
for (const k of keys) {
  for (let w = 1; w <= 52; w++) {
    for (let d = 1; d <= 7; d++) {
      for (const cell of buildPlan(k, w, d)) {
        for (const rx of [cell.primary, cell.accessory]) {
          all++
          const fine = Number.isInteger(rx.sets) && rx.sets >= 1 && rx.sets <= 20
            && /^\d+$/.test(rx.reps) && Number(rx.reps) >= 1
            && rx.intensityPct > 0 && rx.intensityPct <= 100 && rx.intensityPct * 2 === Math.round(rx.intensityPct * 2)
            && rx.rpe >= 1 && rx.rpe <= 10 && rx.rpe * 2 === Math.round(rx.rpe * 2)
            && normaliseTempo(rx.tempo) === rx.tempo
            && rx.restSeconds >= 0 && rx.restSeconds <= 600
          if (!fine && !bad) bad = { k, w, d, rx }
        }
      }
    }
  }
}
ok(`every number it can write fits a row's rules (${all.toLocaleString()} prescriptions, every model, 1–52 weeks, 1–7 days)`, !bad, bad)
ok('a plan always covers every week it is asked for', keys.every((k) => [1, 3, 5, 8, 12, 16, 52].every((w) => new Set(buildPlan(k, w, 2).map((c) => c.week)).size === w)))

const spec = readFileSync(join(__dirname, '..', '..', 'docs', 'periodization-spec.md'), 'utf8')
ok('his answers are what the engine follows (spec §5.5)', /### 5\.5 His answers/.test(spec) && /a deload every 4th week/.test(spec) && /10–15% lighter, 2–4 more reps/.test(spec))

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
