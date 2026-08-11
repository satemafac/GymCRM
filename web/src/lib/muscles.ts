// The muscle vocabulary — the contract shared by the database (`exercises.primary_muscles`
// / `secondary_muscles`), the body-map SVG, and every label in the UI.
//
// Deliberately coarse. A client glancing at their phone mid-set wants "this works your
// lats", not the difference between latissimus dorsi and teres major. Twenty groups is
// enough to draw a readable body map and enough to describe every exercise in the
// trainer's library.

export const MUSCLES = [
  'chest',
  'front_delts',
  'side_delts',
  'rear_delts',
  'traps',
  'upper_back',
  'lats',
  'lower_back',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'hip_flexors',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'abductors',
  'calves',
  // Escape hatch for conditioning work (burpees, "any iso") where naming one muscle
  // would be a lie. Lights the whole silhouette instead.
  'full_body',
] as const

export type Muscle = (typeof MUSCLES)[number]

const LABELS: Record<Muscle, string> = {
  chest: 'Chest',
  front_delts: 'Front Delts',
  side_delts: 'Side Delts',
  rear_delts: 'Rear Delts',
  traps: 'Traps',
  upper_back: 'Upper Back',
  lats: 'Lats',
  lower_back: 'Lower Back',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  hip_flexors: 'Hip Flexors',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  adductors: 'Adductors',
  abductors: 'Abductors',
  calves: 'Calves',
  full_body: 'Full Body',
}

const MUSCLE_SET = new Set<string>(MUSCLES)

export function isMuscle(value: string): value is Muscle {
  return MUSCLE_SET.has(value)
}

/** Drop anything the vocabulary doesn't know, so a stray DB value can't crash a render. */
export function toMuscles(values: string[] | null | undefined): Muscle[] {
  return (values ?? []).filter(isMuscle)
}

export function muscleLabel(muscle: Muscle): string {
  return LABELS[muscle]
}

/** "Chest, Triceps and Front Delts" — for the subtitle under an exercise name. */
export function muscleList(muscles: Muscle[]): string {
  const names = muscles.map(muscleLabel)
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
