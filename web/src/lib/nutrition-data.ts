// Nutrition (O7) — reading a client's targets and log. Every read goes through the caller's own
// client, so RLS decides: the client (or a family member's guardian) and the workspace's staff.
import type { createClient } from '@/lib/supabase/server'
import { addDays } from '@/lib/program-calendar'
import { sumEntries, type DayTotals, type Totals } from '@/lib/nutrition'

type Db = Awaited<ReturnType<typeof createClient>>

export type FoodEntry = Totals & {
  id: string
  name: string
  amount: string | null
  eatenOn: string
}

const num = (v: unknown) => Number(v ?? 0)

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
    calories: num(r.calories),
    protein: num(r.protein_g),
    carbs: num(r.carbs_g),
    fat: num(r.fat_g),
  }
}

const COLUMNS = 'id, name, amount, eaten_on, calories, protein_g, carbs_g, fat_g, created_at'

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
