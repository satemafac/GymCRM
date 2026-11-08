// Nutrition, tracking only (O7) — the arithmetic, kept pure so `verify:nutrition` can hold it.
//
// Targets are grams of protein, carbs and fat, and their calories follow by the 4/4/9 rule (the
// database works them out the same way, nutrition_goals.calories). What a client LOGS keeps the
// calories it was logged with: a label's calories are the truth, and fibre and alcohol make
// 4/4/9 come out a little different.

export type Macros = { protein: number; carbs: number; fat: number }
export type Totals = Macros & { calories: number }

const ZERO: Totals = { calories: 0, protein: 0, carbs: 0, fat: 0 }

/** Calories in grams of protein, carbs and fat. */
export function caloriesOf(m: Macros): number {
  return Math.round(4 * m.protein + 4 * m.carbs + 9 * m.fat)
}

/** A day's entries added up, macros to one decimal like the log stores them. */
export function sumEntries(entries: Totals[]): Totals {
  const t = entries.reduce(
    (a, e) => ({
      calories: a.calories + e.calories,
      protein: a.protein + e.protein,
      carbs: a.carbs + e.carbs,
      fat: a.fat + e.fat,
    }),
    ZERO,
  )
  const r = (n: number) => Math.round(n * 10) / 10
  return { calories: Math.round(t.calories), protein: r(t.protein), carbs: r(t.carbs), fat: r(t.fat) }
}

/** What is left of each target; a negative number is how far over. */
export function remaining(target: Totals, eaten: Totals): Totals {
  const r = (n: number) => Math.round(n * 10) / 10
  return {
    calories: target.calories - eaten.calories,
    protein: r(target.protein - eaten.protein),
    carbs: r(target.carbs - eaten.carbs),
    fat: r(target.fat - eaten.fat),
  }
}

const round5 = (n: number) => Math.max(0, Math.round(n / 5) * 5)

// Mifflin–St Jeor's activity multipliers, against the intake's own four answers.
const ACTIVITY: Record<string, number> = {
  '1-2x / week': 1.375,
  '3-4x / week': 1.55,
  '5-6x / week': 1.725,
  Daily: 1.725,
}

// Weight loss and bulk beside maintenance (O25, his call of 2026-11-07: "suggestion for bulk,
// suggestion for weight loss"). Starting points he adjusts before saving, named here so his own
// numbers are a one-line change once he gives them.
/** Weight loss: this far under maintenance. */
export const CUT_DEFICIT = 0.2
/** …with protein raised to this many grams per kilo, to keep muscle while eating less. */
export const CUT_PROTEIN_G_PER_KG = 2.2
/** Bulk: this far over maintenance. */
export const BULK_SURPLUS = 0.1
/** Maintenance and bulk protein, grams per kilo of bodyweight. */
const PROTEIN_G_PER_KG = 2

export type GoalKind = 'cut' | 'maintain' | 'bulk'
export type GoalOption = Totals & { kind: GoalKind; label: string }

export type Suggestion = Totals & {
  maintenance: number
  notes: string[]
  /** Weight loss, maintenance and bulk, in that order. The top-level numbers are maintenance's. */
  options: GoalOption[]
}

/** Grams for a calorie budget: protein by bodyweight, fat a quarter of the calories, carbs the rest — each to 5 g. */
function macrosFor(calories: number, proteinPerKg: number, weightKg: number): Totals {
  const protein = round5(proteinPerKg * weightKg)
  const fat = round5((0.25 * calories) / 9)
  const carbs = round5((calories - 4 * protein - 9 * fat) / 4)
  return { protein, carbs, fat, calories: caloriesOf({ protein, carbs, fat }) }
}

/**
 * A starting target from a client's intake, for the trainer to adjust: maintenance calories by
 * Mifflin–St Jeor, protein 2 g per kilo of bodyweight, fat a quarter of the calories, and the
 * rest carbs — each rounded to 5 g. It suggests maintenance on purpose: whether this client
 * should eat under or over it is his call, not a formula's.
 *
 * Returns what is missing when the intake cannot support a suggestion, so the screen can say so.
 */
export function suggestTargets(
  intake: {
    weightKg: number | null
    heightCm: number | null
    birthDate: string | null
    gender: string | null
    trainingFrequency: string | null
  },
  today: string,
): Suggestion | { missing: string[] } {
  const missing = [
    !intake.weightKg ? 'weight' : null,
    !intake.heightCm ? 'height' : null,
    !intake.birthDate ? 'date of birth' : null,
  ].filter(Boolean) as string[]
  if (missing.length) return { missing }

  const age = yearsBetween(intake.birthDate!, today)
  const notes: string[] = []
  // The formula has a male and a female constant; anyone else gets the midpoint, said aloud.
  const sexTerm = intake.gender === 'Male' ? 5 : intake.gender === 'Female' ? -161 : -78
  if (intake.gender !== 'Male' && intake.gender !== 'Female') notes.push('the midpoint of the male and female formulas')
  const factor = (intake.trainingFrequency && ACTIVITY[intake.trainingFrequency]) || 1.375
  if (!intake.trainingFrequency || !ACTIVITY[intake.trainingFrequency]) notes.push('light activity, as their training is not in the intake')

  const bmr = 10 * intake.weightKg! + 6.25 * intake.heightCm! - 5 * age + sexTerm
  const maintenance = Math.round(bmr * factor)
  const w = intake.weightKg!
  const maintain = macrosFor(maintenance, PROTEIN_G_PER_KG, w)
  const options: GoalOption[] = [
    { kind: 'cut', label: 'Weight loss', ...macrosFor(Math.round(maintenance * (1 - CUT_DEFICIT)), CUT_PROTEIN_G_PER_KG, w) },
    { kind: 'maintain', label: 'Maintenance', ...maintain },
    { kind: 'bulk', label: 'Bulk', ...macrosFor(Math.round(maintenance * (1 + BULK_SURPLUS)), PROTEIN_G_PER_KG, w) },
  ]
  return { ...maintain, maintenance, notes, options }
}

/** Whole years from one yyyy-mm-dd to another. */
export function yearsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  return ty - fy - (tm < fm || (tm === fm && td < fd) ? 1 : 0)
}

export type DayTotals = { day: string; totals: Totals; entries: number }

/**
 * A week at a glance for the trainer: how many days they logged, their average on those days,
 * and how many of them came within 10% of the calorie target and reached 90% of the protein.
 * Days with nothing logged are not averaged in as zeros — not logging is its own number.
 */
export function weekSummary(days: DayTotals[], target: Totals | null) {
  const logged = days.filter((d) => d.entries > 0)
  const avg = (pick: (t: Totals) => number) =>
    logged.length ? Math.round(logged.reduce((a, d) => a + pick(d.totals), 0) / logged.length) : null
  const onCalories = target
    ? logged.filter((d) => Math.abs(d.totals.calories - target.calories) <= 0.1 * target.calories).length
    : null
  const onProtein = target ? logged.filter((d) => d.totals.protein >= 0.9 * target.protein).length : null
  return {
    daysLogged: logged.length,
    days: days.length,
    avgCalories: avg((t) => t.calories),
    avgProtein: avg((t) => t.protein),
    onCalories,
    onProtein,
  }
}

/**
 * A catalogue food's numbers for an amount eaten, from its per-100 g figures: calories to a
 * whole number, macros to one decimal, as the log stores them.
 */
export function forGrams(per100: Totals, grams: number): Totals {
  const k = Math.max(0, grams) / 100
  const r = (n: number) => Math.round(n * k * 10) / 10
  return { calories: Math.round(per100.calories * k), protein: r(per100.protein), carbs: r(per100.carbs), fat: r(per100.fat) }
}

/** "1 cup", or "1.5 × 1 cup", or "150 g" (or "250 ml", for a drink) — how an amount reads in the log. */
export function amountLabel(quantity: number, portion: { label: string } | null, grams: number, unit: 'g' | 'ml' = 'g'): string {
  if (!portion) return `${Math.round(grams * 10) / 10} ${unit}`
  return quantity === 1 ? portion.label : `${quantity} × ${portion.label}`
}
