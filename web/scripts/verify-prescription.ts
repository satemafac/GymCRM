// A workout row's tempo, % of max and target RPE (O9 step 1, 20261119000001) — pure, no database.
//
// What must hold:
//   * a typed tempo is understood one way: "31x0" is stored "3-1-X-0", and the input's pattern
//     lets through exactly what the server accepts (so the phone refuses what the action would);
//   * whatever the app stores passes the SQL's check;
//   * a percentage of a max becomes a load you can put on a bar, in 5 lb steps;
//   * the words the builder and the player show;
//   * the form's schema: half points for RPE and intensity, the ranges, blank is "none";
//   * the app and the SQL agree: the 90-day window, Epley, and every reader of a row's
//     prescription asks for the three columns.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  MAX_WINDOW_DAYS,
  TEMPO_PATTERN,
  formatHalf,
  normaliseTempo,
  prescriptionParts,
  targetLoadLb,
} from '../src/lib/prescription'
import { templateItemSchema, updateTemplateItemSchema } from '../src/lib/validators'

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const root = join(__dirname, '..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')
const sql = read('supabase/migrations/20261119000001_prescriptions.sql')

// ---- tempo -----------------------------------------------------------------------------------
ok('"3-1-X-0" is kept as written', normaliseTempo('3-1-X-0') === '3-1-X-0')
ok('"31x0" is written out as "3-1-X-0"', normaliseTempo('31x0') === '3-1-X-0')
ok('a lower-case x is an X, and spaces round it go', normaliseTempo('  2-0-x-0 ') === '2-0-X-0')
ok('dashes may be partly there ("3-0X0")', normaliseTempo('3-0X0') === '3-0-X-0')
ok('blank is no tempo', normaliseTempo('') === null && normaliseTempo('   ') === null && normaliseTempo(undefined) === null)
for (const bad of ['3-1-X', '3-1-X-0-0', '10-1-1-0', '3–1–X–0', '3 1 X 0', 'slow', '3-1-Y-0', '3--1-X-0']) {
  ok(`"${bad}" is refused`, normaliseTempo(bad) === undefined)
}

// The browser's pattern (anchored, 'v' flag in current browsers) against the server's reader: a
// tempo the phone lets through must be one the action accepts, and the other way round, or the
// form either refuses a good tempo or lets a bad one reach a refusal that wipes the form.
const pattern = new RegExp(`^(?:${TEMPO_PATTERN})$`, 'v')
const tempos = ['3-1-X-0', '31x0', '3-0X0', '2-0-x-0', 'X-X-X-X', '0000', '3-1-X', '3-1-X-0-0', '10-1-1-0', '3–1–X–0', '3 1 X 0', '3--1-X-0', 'slow', '3-1-Y-0']
ok(
  'the input’s pattern accepts exactly what the server accepts',
  tempos.every((t) => pattern.test(t) === (typeof normaliseTempo(t) === 'string')),
)
const check = sql.match(/check \(tempo ~ '([^']+)'\)/)?.[1]
ok('the SQL check is the one this suite reads', !!check)
const stored = new RegExp(check ?? '^$')
ok(
  'every tempo the app stores passes the SQL check',
  tempos.map(normaliseTempo).filter((t): t is string => typeof t === 'string').every((t) => stored.test(t)),
)
ok('…and one it would not store fails it', !stored.test('31X0') && !stored.test('3-1-x-0'))

// ---- the load -----------------------------------------------------------------------------------
ok('75% of a 100 kg max is 165 lb (165.3, to the nearest 5)', targetLoadLb(75, 100) === 165)
ok('70% of 140 kg is 215 lb (216.0 → 215)', targetLoadLb(70, 140) === 215)
ok('72.5% of 60 kg is 95 lb (95.9 → 95)', targetLoadLb(72.5, 60) === 95)
ok('a load that rounds to nothing is no load', targetLoadLb(10, 1) === null)
let steps = true
for (let kg = 20; kg <= 250; kg += 7.3) for (let pct = 50; pct <= 100; pct += 2.5) steps &&= (targetLoadLb(pct, kg) ?? 0) % 5 === 0
ok('every load is a multiple of 5 lb', steps)

// ---- the words ----------------------------------------------------------------------------------
ok('half points read as such, whole ones without ".0"', formatHalf(8) === '8' && formatHalf(8.5) === '8.5' && formatHalf(72.5) === '72.5')
const full = { intensityPct: 75, rpe: 8, tempo: '3-1-X-0' }
ok(
  'with a max: how heavy, how hard, how fast',
  JSON.stringify(prescriptionParts(full, 100)) === JSON.stringify(['75% of max ≈ 165 lb', 'RPE 8', 'Tempo 3-1-X-0']),
)
ok('without one, the percentage stands alone', prescriptionParts(full)[0] === '75% of max' && prescriptionParts(full, null)[0] === '75% of max')
ok('a max of 0 is no max', prescriptionParts(full, 0)[0] === '75% of max')
ok('half points carry through', JSON.stringify(prescriptionParts({ intensityPct: 72.5, rpe: 8.5, tempo: null })) === JSON.stringify(['72.5% of max', 'RPE 8.5']))
ok('a row with none of them adds nothing', prescriptionParts({ intensityPct: null, rpe: null, tempo: null }, 100).length === 0)
ok('a max with no percentage shows no load', JSON.stringify(prescriptionParts({ intensityPct: null, rpe: 9, tempo: null }, 100)) === JSON.stringify(['RPE 9']))

// ---- the form's schema --------------------------------------------------------------------------
const base = { templateId: crypto.randomUUID(), exerciseId: crypto.randomUUID(), sets: '3' }
const parse = (extra: Record<string, unknown>) => templateItemSchema.safeParse({ ...base, ...extra })
const a = parse({ tempo: '31x0', intensityPct: '72.5', rpe: '8.5' })
ok('a typed row parses: "31x0", "72.5", "8.5"', a.success && a.data.tempo === '3-1-X-0' && a.data.intensityPct === 72.5 && a.data.rpe === 8.5)
const none = parse({})
ok('left blank, all three are none', none.success && none.data.tempo === undefined && none.data.intensityPct === undefined && none.data.rpe === undefined)
const badTempo = parse({ tempo: '3-1-X' })
ok('a bad tempo is refused, saying what one looks like', !badTempo.success && /3-1-X-0/.test(badTempo.error.issues[0].message))
ok('intensity runs 1 to 100', !parse({ intensityPct: '0' }).success && !parse({ intensityPct: '100.5' }).success && parse({ intensityPct: '100' }).success)
ok('…in half percents', !parse({ intensityPct: '72.3' }).success)
ok('RPE runs 1 to 10, in half points', !parse({ rpe: '11' }).success && !parse({ rpe: '0.5' }).success && !parse({ rpe: '8.3' }).success && parse({ rpe: '10' }).success)
const edit = updateTemplateItemSchema.safeParse({ id: crypto.randomUUID(), exerciseId: crypto.randomUUID(), sets: '4', tempo: '2-0-x-0', rpe: '9' })
ok('editing a row reads them the same way', edit.success && edit.data.tempo === '2-0-X-0' && edit.data.rpe === 9)

// ---- the app and the SQL agree ------------------------------------------------------------------
ok(`the app's ${MAX_WINDOW_DAYS}-day window is the SQL's`, MAX_WINDOW_DAYS === 90 && /now\(\) - interval '90 days'/.test(sql))
const stats = read('src/lib/exercise-stats.ts')
ok(
  'the SQL estimates a max as the exercise chart does (Epley)',
  /weightKg \* \(1 \+ reps \/ 30\)/.test(stats) && /s\.weight_kg \* \(1 \+ s\.reps \/ 30\.0\)/.test(sql),
)
ok(
  'the copy function carries all three, in and out',
  /\(tenant_id, template_id[^)]*tempo, intensity_pct, rpe, notes\)/.test(sql) && /i\.tempo, i\.intensity_pct, i\.rpe, i\.notes/.test(sql),
)
const data = read('src/lib/coaching-data.ts')
const readers = data.match(/'[^']*\brest_seconds\b[^']*'/g) ?? []
ok(
  'every query that reads a row’s rest reads the three too',
  readers.length >= 2 && readers.every((q) => /\btempo\b/.test(q) && /\bintensity_pct\b/.test(q) && /\brpe\b/.test(q)),
)
const actions = read('src/app/actions/workouts.ts')
ok(
  'both actions read the three from the form and write them',
  (actions.match(/intensityPct: formData\.get\('intensityPct'\)/g) ?? []).length === 2 &&
    (actions.match(/intensity_pct: intensityPct \?\? null/g) ?? []).length === 2 &&
    (actions.match(/tempo: tempo \?\? null/g) ?? []).length === 2 &&
    (actions.match(/rpe: rpe \?\? null/g) ?? []).length === 2,
)

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
