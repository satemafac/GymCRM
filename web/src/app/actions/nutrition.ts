'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { foodEntrySchema, nutritionGoalSchema } from '@/lib/validators'
import { tenantToday } from '@/lib/check-in-data'
import { addDays } from '@/lib/program-calendar'
import { caloriesOf } from '@/lib/nutrition'

// Nutrition, tracking only (O7). The client writes their own log; the trainer sets the targets.
// RLS is the boundary for both (20261016000001) — these actions only turn its refusals into
// sentences. This file may export only async functions (verify:actions).

export type ActionState = { error?: string; ok?: string } | undefined

// How far back a client can fill in. Further than this the screen does not go, and an old day
// changing under the trainer's weekly view would be its own surprise.
const BACK_DAYS = 30

function refresh(clientId?: string) {
  revalidatePath('/dashboard/nutrition')
  if (clientId) revalidatePath(`/dashboard/clients/${clientId}`)
}

async function dayProblem(db: Awaited<ReturnType<typeof createClient>>, tenantId: string, day: string) {
  const today = await tenantToday(db, tenantId)
  if (day > today) return "That day hasn't happened yet."
  if (day < addDays(today, -BACK_DAYS)) return 'That day is too far back to change.'
  return null
}

function refusal(message: string): string {
  if (/row-level security/i.test(message)) return 'Nutrition tracking is not switched on for you — ask your trainer.'
  if (/not on this roster/i.test(message)) return 'You are not on this roster.'
  return message
}

/** Log something eaten — typed in, or tapped from "recent" (the same fields, filled in). */
export async function logFood(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }
  if (ctx.isCoach) return { error: "Your clients log their food; you see it on each client's page." }

  const parsed = foodEntrySchema.safeParse({
    day: formData.get('day'),
    name: formData.get('name'),
    amount: formData.get('amount') || undefined,
    calories: formData.get('calories'),
    protein: formData.get('protein') || 0,
    carbs: formData.get('carbs') || 0,
    fat: formData.get('fat') || 0,
    source: formData.get('source') || undefined,
    foodId: formData.get('foodId') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const v = parsed.data

  const supabase = await createClient()
  const problem = await dayProblem(supabase, ctx.active.tenant_id, v.day)
  if (problem) return { error: problem }

  const { error } = await supabase.from('food_logs').insert({
    tenant_id: ctx.active.tenant_id,
    client_id: ctx.profileId,
    eaten_on: v.day,
    name: v.name,
    amount: v.amount || null,
    calories: v.calories,
    protein_g: v.protein,
    carbs_g: v.carbs,
    fat_g: v.fat,
    source: v.source,
    food_id: v.foodId ?? null,
  })
  if (error) return { error: refusal(error.message) }

  refresh()
  return { ok: `Logged ${v.name}.` }
}

/** Copy one day's log onto another — "same as yesterday" in one tap, with no meal slots to fill. */
export async function copyFoodDay(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }
  if (ctx.isCoach) return { error: "Your clients log their food; you see it on each client's page." }
  const from = String(formData.get('from') ?? '')
  const to = String(formData.get('to') ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return { error: 'Pick the days.' }

  const supabase = await createClient()
  const problem = await dayProblem(supabase, ctx.active.tenant_id, to)
  if (problem) return { error: problem }

  const { data: rows } = await supabase
    .from('food_logs')
    .select('name, amount, calories, protein_g, carbs_g, fat_g, source, food_id')
    .eq('tenant_id', ctx.active.tenant_id)
    .eq('client_id', ctx.profileId)
    .eq('eaten_on', from)
    .order('created_at')
  if (!rows?.length) return { error: 'Nothing was logged that day.' }

  const { error } = await supabase.from('food_logs').insert(
    rows.map((r) => ({ ...r, tenant_id: ctx.active!.tenant_id, client_id: ctx.profileId, eaten_on: to })),
  )
  if (error) return { error: refusal(error.message) }

  refresh()
  return { ok: `Copied ${rows.length} ${rows.length === 1 ? 'food' : 'foods'}.` }
}

export async function deleteFood(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing entry.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('food_logs')
    .delete()
    .eq('id', id)
    .eq('client_id', ctx.profileId)
    .select('name')
  if (error) return { error: refusal(error.message) }
  if (!data?.length) return { error: 'That entry is already gone.' }

  refresh()
  return { ok: `Removed ${data[0].name as string}.` }
}

/** The trainer sets a client's daily targets: grams of each, and the calories follow. */
export async function setNutritionGoal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }
  if (!ctx.isCoach) return { error: 'Only your trainer sets your targets.' }

  const parsed = nutritionGoalSchema.safeParse({
    clientId: formData.get('clientId'),
    protein: formData.get('protein'),
    carbs: formData.get('carbs'),
    fat: formData.get('fat'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const v = parsed.data

  const supabase = await createClient()
  const { error } = await supabase.from('nutrition_goals').upsert(
    {
      tenant_id: ctx.active.tenant_id,
      client_id: v.clientId,
      protein_g: v.protein,
      carbs_g: v.carbs,
      fat_g: v.fat,
      set_by: ctx.profileId,
    },
    { onConflict: 'tenant_id,client_id' },
  )
  if (error) {
    if (/not on this roster/i.test(error.message)) return { error: 'That client is not on your roster.' }
    return { error: error.message }
  }

  refresh(v.clientId)
  return { ok: `Saved: ${caloriesOf(v).toLocaleString('en-US')} calories a day.` }
}
