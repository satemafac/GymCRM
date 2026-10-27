// Muscle maps for his 500-exercise library (O3) — pure unit tests, no DB.
//
// docs/exercise-library-v2-muscles.json is a PROPOSAL for Terrence to review, not seeded
// anywhere. What can go wrong with it silently is what would go wrong the day it is seeded:
//
//   1. A word the database refuses. `exercises_muscles_known` pins the vocabulary, so a
//      misspelt muscle fails the whole insert — or, worse, a hand-fixed copy drops it and an
//      exercise draws an empty body.
//   2. A "carried" map that is not his. "Carried" tells him he has already approved it, so it
//      gets no second look. If it drifted from what he reviewed, his answer is overwritten by
//      ours with his name on it. The reviewed map is read from the migration that last defined
//      `_exercise_seed_muscles()`, never retyped here.
//   3. The review sheet and the JSON disagreeing — a question he answers that is not in the
//      data, or counts that tell him there is less to check than there is.
import { readdirSync, readFileSync } from 'node:fs'
import { MUSCLES } from '../src/lib/muscles'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean, detail?: unknown[]) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
  if (!cond && detail?.length) console.log('      ', detail.slice(0, 10).join(' | '))
}

const docs = `${import.meta.dirname}/../../docs`
const migrations = `${import.meta.dirname}/../supabase/migrations`

type Entry = {
  name: string
  primary: string[]
  secondary: string[]
  basis: string
  from?: string
  based_on?: string
  confidence: string
  note?: string
}
type V2 = { sections: { name: string; subsections: { exercises: { name: string }[] }[] }[] }

const v2: V2 = JSON.parse(readFileSync(`${docs}/exercise-library-v2.json`, 'utf8'))
const doc: { counts: Record<string, number>; exercises: Entry[] } = JSON.parse(
  readFileSync(`${docs}/exercise-library-v2-muscles.json`, 'utf8'),
)
const sheet = readFileSync(`${docs}/exercise-library-v2-muscle-review.md`, 'utf8')
const entries = doc.exercises
const v2Names = v2.sections.flatMap((s) => s.subsections.flatMap((ss) => ss.exercises.map((e) => e.name)))

// ---- his reviewed map, from the migrations ---------------------------------
// The last migration to define the seed function holds the end state of every review round.
const seedFile = readdirSync(migrations)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .filter((f) => /create (or replace )?function public\._exercise_seed_muscles\(\)/.test(readFileSync(`${migrations}/${f}`, 'utf8')))
  .at(-1)!
const seedSql = readFileSync(`${migrations}/${seedFile}`, 'utf8')
const body = seedSql.split(/create (?:or replace )?function public\._exercise_seed_muscles\(\)/)[1].split('$$')[1]
const arr = (a: string) => (a.startsWith('array') ? [...a.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]) : [])
const reviewed = new Map<string, { primary: string[]; secondary: string[] }>()
const rowLines = body.split('\n').filter((l) => l.trim().startsWith("('"))
const conflicting: string[] = []
for (const m of body.matchAll(
  /\('[^']+', '((?:[^']|'')+)', (array\[[^\]]*\]::text\[\]|'\{\}'::text\[\]), (array\[[^\]]*\]::text\[\]|'\{\}'::text\[\])/g,
)) {
  const name = m[1].replace(/''/g, "'")
  const map = { primary: arr(m[2]), secondary: arr(m[3]) }
  const seen = reviewed.get(name)
  if (seen && JSON.stringify(seen) !== JSON.stringify(map)) conflicting.push(name)
  reviewed.set(name, map)
}
const parsedRows = [...body.matchAll(/\('[^']+', '(?:[^']|'')+', (?:array|'\{\}')/g)].length
ok(`reviewed map read from ${seedFile}: every row parsed (${parsedRows} of ${rowLines.length})`, parsedRows === rowLines.length && parsedRows >= 128)
ok(`a name listed twice in the seed maps the same both times (${reviewed.size} names)`, conflicting.length === 0, conflicting)

// ---- one entry per v2 exercise, same order, nothing extra ------------------
ok(`one entry per v2 exercise (${entries.length} of ${v2Names.length})`, entries.length === v2Names.length)
const misordered = entries.map((e, i) => (e.name === v2Names[i] ? null : `${i + 1}: ${e.name} ≠ ${v2Names[i]}`)).filter(Boolean)
ok('same names, same order as the v2 library', misordered.length === 0, misordered)
const names = new Set(entries.map((e) => e.name))
ok('no exercise has two entries', names.size === entries.length)
const extra = entries.filter((e) => !v2Names.includes(e.name)).map((e) => e.name)
ok('nothing that is not in the v2 library', extra.length === 0, extra)

// ---- the vocabulary and the shape of a map ---------------------------------
const vocab = new Set<string>(MUSCLES)
const bad = (pred: (e: Entry) => boolean) => entries.filter(pred).map((e) => e.name)
const unknown = entries.flatMap((e) => [...e.primary, ...e.secondary].filter((m) => !vocab.has(m)).map((m) => `${e.name}: ${m}`))
ok('every muscle is a word in MUSCLES', unknown.length === 0, unknown)
ok('primary has 1 to 3 muscles', bad((e) => e.primary.length < 1 || e.primary.length > 3).length === 0, bad((e) => e.primary.length < 1 || e.primary.length > 3))
ok('secondary has 0 to 4 muscles', bad((e) => e.secondary.length > 4).length === 0, bad((e) => e.secondary.length > 4))
const dupWithin = bad((e) => new Set(e.primary).size !== e.primary.length || new Set(e.secondary).size !== e.secondary.length)
ok('no muscle listed twice in one list', dupWithin.length === 0, dupWithin)
const both = bad((e) => e.primary.some((m) => e.secondary.includes(m)))
ok('no muscle is both primary and secondary', both.length === 0, both)

// full_body lights the whole figure: it is the only primary, never a secondary. A proposal
// keeps secondaries under it only by reusing one of his full-body maps unchanged.
const fbMixed = bad((e) => e.primary.includes('full_body') && e.primary.length > 1)
ok('full_body is never mixed with named primaries', fbMixed.length === 0, fbMixed)
ok('full_body is never a secondary', bad((e) => e.secondary.includes('full_body')).length === 0, bad((e) => e.secondary.includes('full_body')))
const fbProposed = bad((e) => {
  if (e.basis !== 'proposed' || !e.primary.includes('full_body') || e.secondary.length === 0) return false
  const base = e.based_on ? reviewed.get(e.based_on) : undefined
  return !base || JSON.stringify(base) !== JSON.stringify({ primary: e.primary, secondary: e.secondary })
})
ok('a proposed full_body lists nothing else unless it is his full-body map unchanged', fbProposed.length === 0, fbProposed)

// ---- carried means his reviewed map, exactly -------------------------------
ok('basis is carried or proposed', bad((e) => e.basis !== 'carried' && e.basis !== 'proposed').length === 0)
const carried = entries.filter((e) => e.basis === 'carried')
const noFrom = carried.filter((e) => !e.from || !reviewed.has(e.from)).map((e) => `${e.name} ← ${e.from}`)
ok(`every carried entry's "from" is in his reviewed map (${carried.length} carried)`, noFrom.length === 0, noFrom)
const drifted = carried
  .filter((e) => e.from && reviewed.has(e.from))
  .filter((e) => JSON.stringify(reviewed.get(e.from!)) !== JSON.stringify({ primary: e.primary, secondary: e.secondary }))
  .map((e) => `${e.name} ← ${e.from}`)
ok('every carried map equals his reviewed map exactly', drifted.length === 0, drifted)
ok('a proposal never claims a "from"', bad((e) => e.basis === 'proposed' && e.from !== undefined).length === 0)
const badBase = bad((e) => e.based_on !== undefined && !reviewed.has(e.based_on))
ok('every "based_on" names an exercise in his reviewed map', badBase.length === 0, badBase)

// ---- confidence ------------------------------------------------------------
ok('confidence is sure or review', bad((e) => e.confidence !== 'sure' && e.confidence !== 'review').length === 0)
const silent = bad((e) => e.confidence === 'review' && !e.note?.trim())
ok('every review item carries its question', silent.length === 0, silent)

// ---- the counts, in the JSON and on his sheet ------------------------------
const count = {
  total: entries.length,
  carried: carried.length,
  carried_review: carried.filter((e) => e.confidence === 'review').length,
  proposed_sure: entries.filter((e) => e.basis === 'proposed' && e.confidence === 'sure').length,
  proposed_review: entries.filter((e) => e.basis === 'proposed' && e.confidence === 'review').length,
  review: entries.filter((e) => e.confidence === 'review').length,
}
ok('the JSON counts match its entries', JSON.stringify(count) === JSON.stringify(doc.counts), [JSON.stringify(count), JSON.stringify(doc.counts)])

const row = (label: string) => Number(sheet.match(new RegExp(`^\\| ${label} \\| \\**(\\d+)\\** \\|`, 'm'))?.[1])
ok('sheet: carried count', row('Carried from your reviewed maps') === count.carried)
ok('sheet: proposed-confident count', row('Proposed, confident') === count.proposed_sure)
ok('sheet: proposed-to-check count', row('Proposed, please check') === count.proposed_review)
ok('sheet: total', row('\\*\\*Total\\*\\*') === count.total)
ok('sheet: number of questions', Number(sheet.match(/\*\*Questions for you: (\d+)\*\*/)?.[1]) === count.review)

const questions = sheet.split('## The questions')[1]?.split('\n## ')[0] ?? ''
const asked = [...questions.matchAll(/^- \*\*(.+?)\*\* — /gm)].map((m) => m[1])
const reviewNames = entries.filter((e) => e.confidence === 'review').map((e) => e.name)
const unasked = reviewNames.filter((n) => !asked.includes(n))
ok(`sheet asks every review item (${asked.length} asked)`, unasked.length === 0 && asked.length === reviewNames.length, unasked)
const pairs = [...sheet.matchAll(/^\| (.+?) \| (.+?) \|$/gm)].map((m) => `${m[1]} → ${m[2]}`)
const unlisted = carried.filter((e) => !pairs.includes(`${e.from} → ${e.name}`)).map((e) => e.name)
ok('sheet lists every carried pair', unlisted.length === 0, unlisted)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
