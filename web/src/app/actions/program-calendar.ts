'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import {
  assignProgramSchema,
  calendarProgramSchema,
  programSaleSchema,
  programWorkoutSchema,
  updateCalendarProgramSchema,
} from '@/lib/validators'
import { isTenantClient } from '@/lib/check-in-data'
import { hasProgrammingAccess, type ClientTypeValue } from '@/lib/client-type'
import { formatProgramDate } from '@/lib/program-calendar'

// `templateId`: the workout an add just made, so a blank one can open straight into its editor.
export type ActionState = { error?: string; ok?: string; templateId?: string } | undefined

// Calendar programs (O4): build one as weeks × days, put clients on it from a start date.
// Every multi-step write is one SQL function (20261012000001), so a half-built week or a
// half-assigned calendar cannot happen; these actions validate, call it, and say what happened
// in his words. RLS is the boundary throughout.

async function requireCoach() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return null
  return ctx
}

function refresh(programId?: string) {
  revalidatePath('/dashboard/programs')
  if (programId) revalidatePath(`/dashboard/programs/${programId}`)
}

// The database's refusals, in words he can act on.
function friendly(message: string): string {
  if (/programme not found|program not found/i.test(message)) return 'That program no longer exists.'
  if (/not in this programme/i.test(message)) return 'That week is not in this program.'
  if (/52 weeks/.test(message)) return 'A program can run 52 weeks at most.'
  if (/at least one week/.test(message)) return 'A program needs at least one week.'
  if (/no workouts yet/.test(message)) return 'Put some workouts on the program first.'
  if (/not on your roster/.test(message)) return 'That client is not on your roster.'
  if (/workout not found/i.test(message)) return 'That workout no longer exists.'
  return message
}

export async function createCalendarProgram(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers build programs.' }

  const parsed = calendarProgramSchema.safeParse({
    title: formData.get('title'),
    summary: formData.get('summary') || undefined,
    weeks: formData.get('weeks') || 4,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('programs')
    .insert({
      tenant_id: ctx.active.tenant_id,
      title: parsed.data.title,
      summary: parsed.data.summary || null,
      kind: 'calendar',
      weeks: parsed.data.weeks,
    })
    .select('id')
    .single()
  if (error) return { error: error.message }

  refresh()
  redirect(`/dashboard/programs/${data.id}`)
}

export async function updateCalendarProgram(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers build programs.' }

  const parsed = updateCalendarProgramSchema.safeParse({
    id: formData.get('id'),
    title: formData.get('title'),
    summary: formData.get('summary') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('programs')
    .update({ title: parsed.data.title, summary: parsed.data.summary || null, updated_at: new Date().toISOString() })
    .eq('id', parsed.data.id)
    .eq('tenant_id', ctx.active.tenant_id)
    .eq('kind', 'calendar')
    .select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'That program no longer exists.' }

  refresh(parsed.data.id)
  // Clients already on it keep the name their calendar was given — say so.
  return { ok: 'Saved. Clients already on it keep the name they started with.' }
}

export async function deleteCalendarProgram(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers build programs.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing program.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('programs')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .eq('kind', 'calendar')
    .select('id')
  if (error) {
    // program_purchases is `on delete restrict`: a sold program keeps existing for its buyers.
    if (/foreign key|violates/i.test(error.message)) {
      return { error: 'Someone has bought this program, so it stays. Take it off sale instead.' }
    }
    return { error: error.message }
  }
  if (!data?.length) return { error: 'That program no longer exists.' }

  refresh()
  redirect('/dashboard/programs')
}

export async function addProgramWorkout(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers build programs.' }

  const parsed = programWorkoutSchema.safeParse({
    programId: formData.get('programId'),
    week: formData.get('week'),
    day: formData.get('day'),
    source: formData.get('source') || undefined,
    name: formData.get('name') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { programId, week, day, source, name } = parsed.data

  const supabase = await createClient()
  const { data: placed, error } = await supabase.rpc('program_add_workout', {
    _program: programId,
    _week: week,
    _day: day,
    _source: source ?? null,
    _name: source ? null : (name ?? null),
  })
  if (error) return { error: friendly(error.message) }

  const { data: row } = await supabase
    .from('program_workouts')
    .select('template_id')
    .eq('id', placed as string)
    .maybeSingle()

  refresh(programId)
  return { ok: `Added to week ${week}, day ${day}.`, templateId: (row?.template_id as string | undefined) ?? undefined }
}

/** Take a workout off a program day. The day's copy goes with it; the library is untouched. */
export async function removeProgramWorkout(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers build programs.' }
  const programId = String(formData.get('programId') ?? '')
  const templateId = String(formData.get('templateId') ?? '')
  if (!programId || !templateId) return { error: 'Missing workout.' }

  const supabase = await createClient()
  // Scoped to this program's own copies, so this can never delete a library workout.
  const { data, error } = await supabase
    .from('workout_templates')
    .delete()
    .eq('id', templateId)
    .eq('tenant_id', ctx.active.tenant_id)
    .eq('scope', 'program')
    .eq('program_id', programId)
    .select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'That workout is no longer on this program.' }

  refresh(programId)
  return { ok: 'Removed from the program.' }
}

export async function addProgramWeek(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers build programs.' }
  const programId = String(formData.get('programId') ?? '')
  const after = Number(formData.get('after'))
  const copy = formData.get('copy') === 'true'
  if (!programId || !Number.isInteger(after)) return { error: 'Missing week.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('program_add_week', { _program: programId, _after: after, _copy: copy })
  if (error) return { error: friendly(error.message) }

  refresh(programId)
  return { ok: copy ? `Week ${after} repeated as week ${data}.` : `Week ${data} added.` }
}

export async function removeProgramWeek(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers build programs.' }
  const programId = String(formData.get('programId') ?? '')
  const week = Number(formData.get('week'))
  if (!programId || !Number.isInteger(week)) return { error: 'Missing week.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('program_remove_week', { _program: programId, _week: week })
  if (error) return { error: friendly(error.message) }

  refresh(programId)
  return { ok: `Week ${week} removed.` }
}

export async function assignProgram(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers assign programs.' }

  const parsed = assignProgramSchema.safeParse({
    programId: formData.get('programId'),
    clientId: formData.get('clientId'),
    startOn: formData.get('startOn'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { programId, clientId, startOn } = parsed.data

  const supabase = await createClient()
  if (!(await isTenantClient(supabase, ctx.active.tenant_id, clientId))) {
    return { error: 'That client is not on your roster.' }
  }
  // The database refuses this too (the in-person gate on every assignment), but as a bare
  // policy error. His rule, in his words.
  const { data: target } = await supabase
    .from('profiles')
    .select('client_type, full_name')
    .eq('id', clientId)
    .maybeSingle()
  const who = (target?.full_name as string | null)?.trim() || 'That client'
  if (!hasProgrammingAccess(target?.client_type as ClientTypeValue | null)) {
    return { error: `${who} is in-person, so they can't see workouts. Change them to Hybrid or Online first.` }
  }

  const { error } = await supabase.rpc('assign_program', {
    _program: programId,
    _client: clientId,
    _start: startOn,
  })
  if (error) return { error: friendly(error.message) }

  refresh(programId)
  revalidatePath('/dashboard/workouts')
  revalidatePath(`/dashboard/clients/${clientId}`)
  return { ok: `${who} starts on ${formatProgramDate(startOn)}. Every workout is in their calendar.` }
}

export async function endClientProgram(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers manage programs.' }
  const enrolmentId = String(formData.get('enrolmentId') ?? '')
  const programId = String(formData.get('programId') ?? '')
  if (!enrolmentId) return { error: 'Missing program.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('end_client_program', { _enrolment: enrolmentId })
  if (error) return { error: friendly(error.message) }

  refresh(programId || undefined)
  revalidatePath('/dashboard/workouts')
  const n = typeof data === 'number' ? data : 0
  return {
    ok:
      n === 0
        ? 'Stopped. Nothing was left to take off their calendar.'
        : `Stopped. ${n} ${n === 1 ? 'workout' : 'workouts'} not yet started came off their calendar; what they did stays.`,
  }
}

/**
 * Selling a calendar program (O8): its storefront details (price, link, description, the "what
 * you get" checklist) and whether it is on sale. One action behind the section's three buttons,
 * so the page shows one outcome, the latest — with two, a stale "Saved." sat beside a newer
 * "Taken off sale."
 *
 *   intent=save       writes the details. Never puts it on sale.
 *   intent=publish    writes them AND puts it on sale, in one update: what is on screen is what
 *                     goes live. Publishing the last save instead would sell at the old price a
 *                     trainer had just retyped and not saved.
 *   intent=unpublish  takes it off sale. Never takes it from anyone who bought it.
 */
export async function updateProgramSale(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers sell programs.' }
  const intent = String(formData.get('intent') ?? 'save')
  const supabase = await createClient()

  if (intent === 'unpublish') {
    const id = String(formData.get('id') ?? '')
    if (!id) return { error: 'Missing program.' }
    const { data, error } = await supabase
      .from('programs')
      .update({ is_published: false, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('tenant_id', ctx.active.tenant_id)
      .eq('kind', 'calendar')
      .select('id')
    if (error) return { error: error.message }
    if (!data?.length) return { error: 'That program no longer exists.' }
    refresh(id)
    return { ok: 'Taken off sale. Anyone who bought it keeps it.' }
  }

  const parsed = programSaleSchema.safeParse({
    id: formData.get('id'),
    slug: formData.get('slug'),
    priceDollars: formData.get('priceDollars'),
    description: formData.get('description') || undefined,
    // One per line; blank lines are spacing, not benefits.
    benefits: String(formData.get('benefits') ?? '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { id, slug, priceDollars, description, benefits } = parsed.data
  const publish = intent === 'publish'

  if (publish) {
    // A buyer of an empty program would be charged and handed nothing — provisioning refuses it.
    const { count } = await supabase
      .from('program_workouts')
      .select('id', { count: 'exact', head: true })
      .eq('program_id', id)
    if (!count) return { error: 'Put some workouts on it before you sell it.' }
  }

  const { data, error } = await supabase
    .from('programs')
    .update({
      slug,
      price_cents: Math.round(priceDollars * 100),
      description: description || null,
      benefits,
      // Only ever switched ON here; a plain save leaves an on-sale program on sale.
      ...(publish ? { is_published: true } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .eq('kind', 'calendar')
    .select('id')
  if (error) {
    // programs_tenant_slug_idx: one link per program in a workspace.
    if (/duplicate|unique/i.test(error.message)) return { error: 'Another of your programs already uses that link.' }
    return { error: error.message }
  }
  if (!data?.length) return { error: 'That program no longer exists.' }

  refresh(id)
  return { ok: publish ? 'On sale. Share the link anywhere — buyers start on day 1 the day they pay.' : 'Saved.' }
}
