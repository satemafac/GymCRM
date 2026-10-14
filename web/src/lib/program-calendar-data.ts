// Reads for calendar programs (O4): the list, one program with its schedule, and who is on it.
// Staff only — RLS refuses everyone else (20261012000001).
import type { createClient } from '@/lib/supabase/server'
import { programDate } from '@/lib/program-calendar'

type Db = Awaited<ReturnType<typeof createClient>>

export type CalendarProgramSummary = {
  id: string
  title: string
  summary: string | null
  weeks: number
  workoutCount: number
  /** Clients on it now — not stopped, not finished. */
  activeClients: number
}

export type ProgramWorkout = {
  /** The schedule row. */
  id: string
  week: number
  day: number
  position: number
  /** The program's own copy of the workout. */
  templateId: string
  name: string
  notes: string | null
  itemCount: number
}

export type ProgramEnrolment = {
  id: string
  clientId: string
  clientName: string
  startOn: string
  weeks: number
  endedAt: string | null
  purchased: boolean
}

export type ProgramSale = {
  slug: string | null
  priceCents: number | null
  description: string | null
  benefits: string[]
  isPublished: boolean
  salesCount: number
}

export type CalendarProgram = {
  id: string
  title: string
  summary: string | null
  weeks: number
  workouts: ProgramWorkout[]
  enrolments: ProgramEnrolment[]
  /** What the storefront shows, and whether it is on sale (O8). */
  sale: ProgramSale
}

export async function getCalendarPrograms(
  db: Db,
  tenantId: string,
  today: string,
): Promise<CalendarProgramSummary[]> {
  const [{ data: programs }, { data: placed }, { data: enrolled }] = await Promise.all([
    db
      .from('programs')
      .select('id, title, summary, weeks')
      .eq('tenant_id', tenantId)
      .eq('kind', 'calendar')
      .order('title'),
    db.from('program_workouts').select('program_id').eq('tenant_id', tenantId),
    db
      .from('client_programs')
      .select('program_id, start_on, weeks, ended_at')
      .eq('tenant_id', tenantId)
      .is('ended_at', null)
      .not('program_id', 'is', null),
  ])

  const workouts = new Map<string, number>()
  for (const r of placed ?? []) workouts.set(r.program_id as string, (workouts.get(r.program_id as string) ?? 0) + 1)
  const active = new Map<string, number>()
  for (const e of enrolled ?? []) {
    // Past its last day (day 7 of the last week): finished, not "on it".
    if (programDate(e.start_on as string, e.weeks as number, 7) < today) continue
    active.set(e.program_id as string, (active.get(e.program_id as string) ?? 0) + 1)
  }

  return (programs ?? []).map((p) => ({
    id: p.id as string,
    title: p.title as string,
    summary: (p.summary as string | null) ?? null,
    weeks: p.weeks as number,
    workoutCount: workouts.get(p.id as string) ?? 0,
    activeClients: active.get(p.id as string) ?? 0,
  }))
}

export async function getCalendarProgram(
  db: Db,
  tenantId: string,
  programId: string,
): Promise<CalendarProgram | null> {
  const { data: program } = await db
    .from('programs')
    .select('id, title, summary, weeks, slug, price_cents, description, benefits, is_published')
    .eq('id', programId)
    .eq('tenant_id', tenantId)
    .eq('kind', 'calendar')
    .maybeSingle()
  if (!program) return null

  const [{ data: rows }, { data: enrolments }, { count: salesCount }] = await Promise.all([
    db
      .from('program_workouts')
      .select('id, week, day, position, template_id, workout_templates(name, notes, workout_template_items(count))')
      .eq('program_id', programId)
      .order('week')
      .order('day')
      .order('position'),
    db
      .from('client_programs')
      .select('id, client_id, start_on, weeks, ended_at, purchase_id')
      .eq('program_id', programId)
      .order('start_on', { ascending: false }),
    db
      .from('program_purchases')
      .select('id', { count: 'exact', head: true })
      .eq('program_id', programId),
  ])

  const clientIds = [...new Set((enrolments ?? []).map((e) => e.client_id as string))]
  const names = new Map<string, string>()
  if (clientIds.length) {
    const { data: profiles } = await db.from('profiles').select('id, full_name, email').in('id', clientIds)
    for (const p of profiles ?? []) {
      names.set(p.id as string, (p.full_name as string | null)?.trim() || (p.email as string | null) || 'Client')
    }
  }

  return {
    id: program.id as string,
    title: program.title as string,
    summary: (program.summary as string | null) ?? null,
    weeks: program.weeks as number,
    workouts: (rows ?? []).map((r) => {
      const t = (Array.isArray(r.workout_templates) ? r.workout_templates[0] : r.workout_templates) as
        | { name: string; notes: string | null; workout_template_items?: { count: number }[] }
        | undefined
      return {
        id: r.id as string,
        week: r.week as number,
        day: r.day as number,
        position: r.position as number,
        templateId: r.template_id as string,
        name: t?.name ?? 'Workout',
        notes: t?.notes ?? null,
        itemCount: t?.workout_template_items?.[0]?.count ?? 0,
      }
    }),
    enrolments: (enrolments ?? []).map((e) => ({
      id: e.id as string,
      clientId: e.client_id as string,
      clientName: names.get(e.client_id as string) ?? 'Client',
      startOn: e.start_on as string,
      weeks: e.weeks as number,
      endedAt: (e.ended_at as string | null) ?? null,
      purchased: !!e.purchase_id,
    })),
    sale: {
      slug: (program.slug as string | null) ?? null,
      priceCents: (program.price_cents as number | null) ?? null,
      description: (program.description as string | null) ?? null,
      benefits: Array.isArray(program.benefits) ? (program.benefits as string[]) : [],
      isPublished: program.is_published === true,
      salesCount: salesCount ?? 0,
    },
  }
}
