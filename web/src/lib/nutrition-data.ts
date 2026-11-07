// Nutrition (O7) — reading a client's targets and log. Every read goes through the caller's own
// client, so RLS decides: the client (or a family member's guardian) and the workspace's staff.
import type { createClient } from '@/lib/supabase/server'
import { addDays } from '@/lib/program-calendar'
import { sumEntries, type DayTotals, type Totals } from '@/lib/nutrition'
import { fillWeek, type RosterDayRow } from '@/lib/nutrition-roster'

type Db = Awaited<ReturnType<typeof createClient>>

const num = (v: unknown) => Number(v ?? 0)

export type FoodEntry = Totals & {
  id: string
  name: string
  amount: string | null
  eatenOn: string
  /** Where it came from: typed in ('quick') or the catalogue ('usda', later 'off'). */
  source: string
  foodId: string | null
}

/**
 * A food from the catalogue (public.foods): numbers per 100 g, and its household portions. A
 * drink scanned from Open Food Facts is per 100 ml instead (`unit`, with or without a serving);
 * `grams` then counts millilitres, so the arithmetic is the same and only the words change.
 */
export type CatalogFood = {
  id: string
  name: string
  category: string | null
  per100: Totals
  portions: { label: string; grams: number }[]
  unit: 'g' | 'ml'
}

export function toCatalogFood(r: Record<string, unknown>): CatalogFood {
  const portions = Array.isArray(r.portions) ? (r.portions as { label: unknown; grams: unknown; unit?: unknown }[]) : []
  const usable = portions.filter((p) => typeof p.label === 'string' && Number(p.grams) > 0)
  return {
    id: r.id as string,
    name: r.name as string,
    category: (r.category as string | null) ?? null,
    per100: { calories: num(r.calories), protein: num(r.protein_g), carbs: num(r.carbs_g), fat: num(r.fat_g) },
    portions: usable.map((p) => ({ label: p.label as string, grams: Number(p.grams) })),
    // The food's own unit (20261025000003); a serving in ml said so before that column existed.
    unit: r.unit === 'ml' || usable.some((p) => p.unit === 'ml') ? 'ml' : 'g',
  }
}


/** The client's targets, or null until the trainer has set them. */
export async function getNutritionGoal(db: Db, tenantId: string, clientId: string): Promise<Totals | null> {
  const { data } = await db
    .from('nutrition_goals')
    .select('protein_g, carbs_g, fat_g, calories')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .maybeSingle()
  if (!data) return null
  return {
    calories: num(data.calories),
    protein: num(data.protein_g),
    carbs: num(data.carbs_g),
    fat: num(data.fat_g),
  }
}

function toEntry(r: Record<string, unknown>): FoodEntry {
  return {
    id: r.id as string,
    name: r.name as string,
    amount: (r.amount as string | null) ?? null,
    eatenOn: r.eaten_on as string,
    source: (r.source as string) ?? 'quick',
    foodId: (r.food_id as string | null) ?? null,
    calories: num(r.calories),
    protein: num(r.protein_g),
    carbs: num(r.carbs_g),
    fat: num(r.fat_g),
  }
}

const COLUMNS = 'id, name, amount, eaten_on, calories, protein_g, carbs_g, fat_g, source, food_id, created_at'

/** One day's log, in the order it was eaten (logged). */
export async function getFoodLog(db: Db, tenantId: string, clientId: string, day: string): Promise<FoodEntry[]> {
  const { data } = await db
    .from('food_logs')
    .select(COLUMNS)
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .eq('eaten_on', day)
    .order('created_at')
  return (data ?? []).map(toEntry)
}

/** The seven days ending on `endDay`, oldest first, each with its totals — empty days included. */
export async function getNutritionWeek(db: Db, tenantId: string, clientId: string, endDay: string): Promise<DayTotals[]> {
  const startDay = addDays(endDay, -6)
  const { data } = await db
    .from('food_logs')
    .select('eaten_on, calories, protein_g, carbs_g, fat_g')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .gte('eaten_on', startDay)
    .lte('eaten_on', endDay)
  const rows = (data ?? []).map((r) => ({
    day: r.eaten_on as string,
    t: { calories: num(r.calories), protein: num(r.protein_g), carbs: num(r.carbs_g), fat: num(r.fat_g) },
  }))
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(startDay, i)
    const mine = rows.filter((r) => r.day === day).map((r) => r.t)
    return { day, totals: sumEntries(mine), entries: mine.length }
  })
}

/**
 * What they eat often, newest first: the last month's entries with repeats folded together, so
 * "Greek yogurt, 1 cup" is one tap rather than a re-type. The same name with different numbers
 * stays separate — a bigger portion is a different entry.
 */
export async function getRecentFoods(db: Db, tenantId: string, clientId: string, today: string, limit = 8): Promise<FoodEntry[]> {
  const { data } = await db
    .from('food_logs')
    .select(COLUMNS)
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .gte('eaten_on', addDays(today, -30))
    .order('created_at', { ascending: false })
    .limit(200)
  const seen = new Set<string>()
  const out: FoodEntry[] = []
  for (const e of (data ?? []).map(toEntry)) {
    const key = [e.name.trim().toLowerCase(), e.amount ?? '', e.calories, e.protein, e.carbs, e.fat].join('|')
    if (seen.has(key)) continue
    seen.add(key)
    out.push(e)
    if (out.length >= limit) break
  }
  return out
}

/**
 * Every client's logging at once, for the trainer's Nutrition tab (O18): the last day each logged
 * anything and their seven days ending `today`, keyed by client. Added up in SQL
 * (`nutrition_roster`, 20261107000001) — read as rows, a busy week would pass PostgREST's
 * 1000-row cap and be cut short without a word. A client who has never logged is absent.
 */
export async function getNutritionRoster(
  db: Db,
  tenantId: string,
  today: string,
): Promise<Map<string, { lastLoggedOn: string; week: DayTotals[] }>> {
  const { data, error } = await db.rpc('nutrition_roster', { _tenant: tenantId, _today: today })
  if (error) throw new Error(`nutrition_roster: ${error.message}`)
  const rows = (data ?? []) as { client_id: string; last_logged_on: string; days: RosterDayRow[] | null }[]
  return new Map(rows.map((r) => [r.client_id, { lastLoggedOn: r.last_logged_on, week: fillWeek(r.days ?? [], today) }]))
}

/** Every client's targets, keyed by client — the roster's other half. */
export async function getNutritionGoals(db: Db, tenantId: string): Promise<Map<string, Totals>> {
  const { data } = await db.from('nutrition_goals').select('client_id, protein_g, carbs_g, fat_g, calories').eq('tenant_id', tenantId)
  return new Map(
    (data ?? []).map((g) => [
      g.client_id as string,
      { calories: num(g.calories), protein: num(g.protein_g), carbs: num(g.carbs_g), fat: num(g.fat_g) },
    ]),
  )
}

/** The last day anything was logged, for "last logged 5 days ago" on the trainer's side. */
export async function lastLoggedOn(db: Db, tenantId: string, clientId: string): Promise<string | null> {
  const { data } = await db
    .from('food_logs')
    .select('eaten_on')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .order('eaten_on', { ascending: false })
    .limit(1)
    .maybeSingle()
  return (data?.eaten_on as string | undefined) ?? null
}
