// The exercise category list — one list for every screen (lib/exercise-categories.ts).
//
// Pure unit tests. The database half (the Core + Stability merge itself) is
// verify-categories.mjs.
import { readFileSync } from 'node:fs'
import {
  EXERCISE_CATEGORIES,
  categoryOptions,
  primaryMuscleLabel,
} from '../src/lib/exercise-categories'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}
const same = (a: readonly string[], b: readonly string[]) => JSON.stringify(a) === JSON.stringify(b)

// ---- the list itself (his text of 2026-10-07) -------------------------------
ok('Core and Stability are one category now', EXERCISE_CATEGORIES.includes('Core/Stability'))
ok(
  'neither survives on its own',
  !(EXERCISE_CATEGORIES as readonly string[]).includes('Core') &&
    !(EXERCISE_CATEGORIES as readonly string[]).includes('Stability'),
)
ok('Performance is offered', EXERCISE_CATEGORIES.includes('Performance'))

// His expanded library is filed under these exact names. If the two drift, importing it (O3)
// files 500 exercises under headings the app does not offer.
const v2 = JSON.parse(
  readFileSync(`${import.meta.dirname}/../../docs/exercise-library-v2.json`, 'utf8'),
) as { categories: string[] }
ok('the list matches his expanded library’s categories, in order', same(EXERCISE_CATEGORIES, v2.categories))

// ---- what the pickers offer --------------------------------------------------
ok('with nothing filed yet, every standard category is still offered', same(categoryOptions([]), EXERCISE_CATEGORIES))
ok(
  'a trainer’s own categories follow the standard ones, alphabetically, once each',
  same(categoryOptions(['Kettlebell', 'Core/Stability', 'Animal flow', 'Kettlebell']), [
    ...EXERCISE_CATEGORIES,
    'Animal flow',
    'Kettlebell',
  ]),
)
ok('stray whitespace never makes a second "Cardio"', same(categoryOptions(['Cardio ', ' Cardio']), EXERCISE_CATEGORIES))
ok('a blank category is never offered', !categoryOptions(['', '   ']).includes(''))
ok(
  'a workspace still holding pre-merge rows sees them as its own, not as standard',
  same(categoryOptions(['Core']), [...EXERCISE_CATEGORIES, 'Core']),
)

// ---- wording -----------------------------------------------------------------
ok('a mobility drill has a target area', primaryMuscleLabel('Mobility') === 'Target area')
ok('everything else has a primary muscle', primaryMuscleLabel('Core/Stability') === 'Primary' && primaryMuscleLabel('Performance') === 'Primary')

// ---- the SQL agrees ----------------------------------------------------------
// New workspaces are seeded through public._exercise_category, which maps the curated list's
// old Core and Stability on the way in. Whatever it maps them to must be a category the app
// offers, or every new workspace starts with 42 exercises under a heading no picker shows.
const sql = readFileSync(
  `${import.meta.dirname}/../supabase/migrations/20261011000002_core_stability_and_performance.sql`,
  'utf8',
)
const mapped = sql.match(/when _category in \('Core', 'Stability'\) then '([^']+)'/)?.[1]
ok(`the seeder maps Core and Stability to a category the app offers (${mapped})`, !!mapped && (EXERCISE_CATEGORIES as readonly string[]).includes(mapped))
const mergedInto = sql.match(/merge_exercise_categories\(null, array\['Core', 'Stability'\], '([^']+)'\)/)?.[1]
ok('and existing workspaces were merged into the same one', !!mergedInto && mergedInto === mapped)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
