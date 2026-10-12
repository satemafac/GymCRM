// The categories an exercise library is organised by — one list for every screen that offers
// them. It used to be written out twice (the library page and the workout builder), which is
// how a category change becomes a half-change.
//
// 2026-10-07, Terrence (O2): Core and Stability merged into "Core/Stability", and Performance
// added for broad jumps, sprints and the like. The database merge is 20261011000002; the names
// match his expanded library (docs/exercise-library-v2.json), which is filed the same way.
//
// `category` stays free text in the database on purpose: a trainer who files something under
// his own heading keeps it, and it shows up after these.
export const EXERCISE_CATEGORIES = [
  'Upper Body',
  'Lower Body',
  'Core/Stability',
  'Cardio',
  'Mobility',
  'Performance',
] as const

export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number]

/**
 * The categories to offer: the standard ones in their usual order, then any of the trainer's
 * own that exercises are actually filed under, alphabetically. Blank values are dropped.
 */
export function categoryOptions(inUse: Iterable<string>): string[] {
  const standard: readonly string[] = EXERCISE_CATEGORIES
  const custom = [...new Set([...inUse].map((c) => c.trim()))]
    .filter((c) => c && !standard.includes(c))
    .sort((a, b) => a.localeCompare(b))
  return [...standard, ...custom]
}

/**
 * What the main muscles are called for an exercise in this category. A mobility drill has a
 * target area rather than a prime mover, and "Primary: hamstrings" on a stretch reads wrong.
 */
export function primaryMuscleLabel(category: string): 'Target area' | 'Primary' {
  return category === 'Mobility' ? 'Target area' : 'Primary'
}
