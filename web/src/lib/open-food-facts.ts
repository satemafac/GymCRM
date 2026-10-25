// Open Food Facts (O7, step 3) — a scanned product, turned into a row of our food catalogue.
//
// This is the boundary. The lookup route writes what this returns into `foods` with the SERVICE
// ROLE — the one table every workspace reads — from JSON anyone in the world can edit. So nothing
// reaches the catalogue except through `mapOffProduct`, which is pure and held by
// `verify:barcode`: a name we can show, calories we believe, macros that fit in 100 g, and a
// serving only when the label says how much it weighs. Anything else is refused with a reason
// the client can read, and they type the label in instead.
//
// Open Food Facts' numbers are "per 100 g, or per 100 ml for a drink" (its `_100g` fields), and a
// drink's serving is in ml. A drink is kept per 100 ml with its serving in ml, so "1 can" of a
// 330 ml drink is exactly 3.3 × its per-100 figures — the portion records its unit and the
// chooser says "ml" rather than pretending it weighed it. The data is the Open Database Licence:
// wherever a product is shown, so is "Product data: Open Food Facts".
import { offFoodId } from '@/lib/barcode'

export const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'generic_name',
  'generic_name_en',
  'brands',
  'nutriments',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'product_quantity_unit',
  'quantity',
].join(',')

export const offProductUrl = (code: string) =>
  `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${OFF_FIELDS}`

/** Who is asking, as Open Food Facts asks every app to say: the app and where it lives. */
export const OFF_USER_AGENT = 'UntappedPotential/1.0 (+https://untapped-potential-rho.vercel.app)'

export type FoodPortion = { label: string; grams: number; unit?: 'ml' }

/** A `foods` row, ready to insert. */
export type OffFoodRow = {
  id: string
  source: 'off'
  name: string
  category: null
  rank: number
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  portions: FoodPortion[]
  /** 'ml' for a drink, whose figures are per 100 ml. */
  unit: 'g' | 'ml'
}

export type OffUnusable = 'not_found' | 'no_name' | 'no_nutrition' | 'implausible'

export type OffMapping =
  | { ok: true; row: OffFoodRow; notes: string[] }
  | { ok: false; reason: OffUnusable; message: string }

// After the USDA's foods in search: a scanned product is one brand's version of a food, and
// searching "yogurt" should offer yogurt before somebody's tub of it.
const OFF_RANK = 3
const KJ_PER_KCAL = 4.184
const NAME_MAX = 200
const LABEL_MAX = 40

/** A number from Open Food Facts, which sends numbers and numeric strings ("6,3" included). */
function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.trim().replace(',', '.'))
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** Text we can show: control characters out, runs of whitespace one space, trimmed. */
function clean(v: unknown): string {
  if (typeof v !== 'string') return ''
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
}

function clip(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + '…'
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places

/** "Nutella" + "Ferrero, Nutella" → "Nutella"; "Greek yogurt" + "Fage" → "Fage Greek yogurt". */
export function offName(product: Record<string, unknown>): string {
  const name =
    clean(product.product_name_en) || clean(product.product_name) || clean(product.generic_name_en) || clean(product.generic_name)
  if (!name) return ''
  // A product can list several brands (maker, then line); if the name already carries any of
  // them it reads fine as it is, otherwise the first leads. A brand that is the company behind
  // the name says it too: "Coca-Cola" under "COCA-COLA SERVICES SA/NV", its real record, is not
  // improved by putting the company first.
  const brands = String(product.brands ?? '').split(',').map(clean).filter(Boolean)
  const lower = name.toLowerCase()
  const named = brands.some((b) => lower.includes(b.toLowerCase()) || b.toLowerCase().includes(lower))
  const full = brands.length && !named ? `${brands[0]} ${name}` : name
  return clip(full, NAME_MAX)
}

/**
 * The serving, when the label gives its weight (or, for a drink, its volume): "1 bar (40 g)" →
 * { label: "1 bar", grams: 40 }. Without a weight there is no portion — grams are always offered.
 */
export function offServing(product: Record<string, unknown>): FoodPortion | null {
  const size = clean(product.serving_size)
  let amount = num(product.serving_quantity)
  let unit = clean(product.serving_quantity_unit).toLowerCase()
  // Older products carry only the printed text; read the amount off it ("2 biscuits (25 g)").
  const printed = [...size.matchAll(/(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|ml)\b/gi)].pop()
  if ((!amount || !unit) && printed) {
    amount = num(printed[1])
    unit = printed[2].toLowerCase()
  }
  if (!amount || amount <= 0 || amount > 5000) return null
  const kind = unit === 'ml' ? 'ml' : /^(g|gr|grams?)$/.test(unit) ? 'g' : null
  if (!kind) return null

  // The words before the amount name the portion ("1 bar"); a bare "40 g" is just "1 serving".
  const words = clean(size.replace(/\(?\s*\d+(?:[.,]\d+)?\s*(g|gr|grams?|ml)\b\s*\)?/gi, ' ')).replace(/[\s=:,;-]+$/, '')
  const label = clip(words && /[a-z]/i.test(words) ? words : '1 serving', LABEL_MAX)
  const portion: FoodPortion = { label, grams: round(amount, 1) }
  if (kind === 'ml') portion.unit = 'ml'
  return portion
}

/** Whether the packet holds a liquid: its quantity is in ml, cl or l rather than grams. */
export function offIsDrink(product: Record<string, unknown>): boolean {
  const unit = clean(product.product_quantity_unit).toLowerCase()
  if (unit) return unit === 'ml'
  return /\d\s*(ml|cl|l)\b/i.test(clean(product.quantity))
}

/**
 * Open Food Facts' answer for one barcode → a catalogue row, or why it cannot be one.
 * `code` is the canonical barcode (`barcodeCandidates`), never the product's own `code` field.
 */
export function mapOffProduct(code: string, body: unknown): OffMapping {
  const b = (body ?? {}) as Record<string, unknown>
  const product = b.product as Record<string, unknown> | undefined
  if (b.status !== 1 && b.status !== '1') return { ok: false, reason: 'not_found', message: 'Open Food Facts doesn’t have this product.' }
  if (!product || typeof product !== 'object') return { ok: false, reason: 'not_found', message: 'Open Food Facts doesn’t have this product.' }

  const name = offName(product)
  if (!name) return { ok: false, reason: 'no_name', message: 'Open Food Facts has this barcode but not the product’s name.' }

  const n = (product.nutriments ?? {}) as Record<string, unknown>
  const notes: string[] = []

  // Calories: the kcal figure, or the kilojoules converted. OFF's plain `energy` is kJ.
  const kcal = num(n['energy-kcal_100g'])
  const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g'])
  const fromKj = kj !== null ? kj / KJ_PER_KCAL : null
  let calories: number | null = null
  if (kcal !== null && kcal >= 0 && kcal <= 1000) calories = kcal
  else if (fromKj !== null && fromKj >= 0 && fromKj <= 1000) {
    calories = fromKj
    notes.push(kcal === null ? 'calories converted from kilojoules' : 'calories taken from kilojoules; the kcal figure was impossible')
  } else if (kcal !== null || kj !== null) {
    return { ok: false, reason: 'implausible', message: 'The calories Open Food Facts has for this product can’t be right.' }
  }
  if (calories === null) return { ok: false, reason: 'no_nutrition', message: 'Open Food Facts has this product but not its calories.' }

  // Macros: grams in 100 g, so none can be negative or above 100. A hair over (rounding on the
  // label, "100.4") is let through as 100; anything more is somebody's typo, and refused.
  const macros = { protein: 'proteins_100g', carbs: 'carbohydrates_100g', fat: 'fat_100g' } as const
  const grams: Record<keyof typeof macros, number> = { protein: 0, carbs: 0, fat: 0 }
  for (const [k, field] of Object.entries(macros) as [keyof typeof macros, string][]) {
    const v = num(n[field])
    if (v === null) {
      notes.push(`no ${k} figure, logged as 0`)
      continue
    }
    if (v < 0 || v > 101) return { ok: false, reason: 'implausible', message: `The ${k} Open Food Facts has for this product can’t be right.` }
    if (v > 100) notes.push(`${k} read as 100 g (the label said ${v})`)
    grams[k] = Math.min(v, 100)
  }
  if (grams.protein + grams.carbs + grams.fat > 105) {
    return { ok: false, reason: 'implausible', message: 'The macros Open Food Facts has for this product add up to more than the food.' }
  }

  const serving = offServing(product)
  // A serving says which it is in; without one the packet does ("330 ml", "0,5 l"). A drink is
  // still a drink when its label has no serving size, and would otherwise log "250 g".
  const unit = serving ? (serving.unit ?? 'g') : offIsDrink(product) ? 'ml' : 'g'
  return {
    ok: true,
    notes,
    row: {
      id: offFoodId(code),
      source: 'off',
      name,
      category: null,
      rank: OFF_RANK,
      calories: round(calories, 1),
      protein_g: round(grams.protein, 2),
      carbs_g: round(grams.carbs, 2),
      fat_g: round(grams.fat, 2),
      portions: serving ? [serving] : [],
      unit,
    },
  }
}
