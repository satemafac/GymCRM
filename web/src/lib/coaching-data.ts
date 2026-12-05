import type { createClient } from '@/lib/supabase/server'
import { toMuscles, type Muscle } from '@/lib/muscles'
import { categoryOptions } from '@/lib/exercise-categories'

type DB = Awaited<ReturnType<typeof createClient>>


export type ExerciseRow = {
  id: string
  name: string
  category: string
  videoUrl: string | null
  notes: string | null
  isSeeded: boolean
  isActive: boolean
  /** Our 20-muscle vocabulary. Carried here so the builder can edit a map in place. */
  primaryMuscles: Muscle[]
  secondaryMuscles: Muscle[]
}

// One PostgREST response holds at most this many rows (max_rows, supabase/config.toml, and
// Supabase's hosted default), and a longer result is cut short with no error and no flag.
const READ_PAGE = 1000

// The tenant's library. RLS already scopes reads to members, so the tenant filter here is
// just an index hit rather than a security boundary.
//
// Read a page at a time. His workspace held 665 exercises in November 2026 and his v2
// library adds 500, so one select would come back at exactly 1000 and the library, the
// workout builder's picker and the program builder would quietly lose the rest. The order
// is total — (tenant, name, category) is unique, and id breaks any tie regardless — so no
// row falls between two pages. A page that fails throws rather than return a library with
// a hole in it.
export async function getExercises(db: DB, tenantId: string): Promise<ExerciseRow[]> {
  const data = []
  for (let from = 0; ; from += READ_PAGE) {
    const { data: page, error } = await db
      .from('exercises')
      .select('id, name, category, video_url, notes, is_seeded, is_active, primary_muscles, secondary_muscles')
      .eq('tenant_id', tenantId)
      .order('category', { ascending: true })
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + READ_PAGE - 1)
    if (error) throw new Error(`exercises: ${error.message}`)
    data.push(...(page ?? []))
    if (!page || page.length < READ_PAGE) break
  }

  return data.map((e) => ({
    id: e.id as string,
    name: e.name as string,
    category: e.category as string,
    videoUrl: (e.video_url ?? null) as string | null,
    notes: (e.notes ?? null) as string | null,
    isSeeded: !!e.is_seeded,
    isActive: !!e.is_active,
    primaryMuscles: toMuscles(e.primary_muscles as string[] | null),
    secondaryMuscles: toMuscles(e.secondary_muscles as string[] | null),
  }))
}

// The categories an exercise can be filed under in this workspace — the standard ones, then
// any of the trainer's own in use — for a screen that edits one exercise and so has no library
// list to derive them from (the exercise's own page). The database answers with the distinct
// categories as one value (exercise_categories, 20261128000002): a select of every row's
// category would stop at 1000 rows, and a custom category filed only past that would vanish.
export async function getExerciseCategories(db: DB, tenantId: string): Promise<string[]> {
  const { data, error } = await db.rpc('exercise_categories', { _tenant: tenantId })
  if (error) throw new Error(`exercise_categories: ${error.message}`)
  return categoryOptions((data ?? []) as string[])
}

export type TemplateRow = {
  id: string
  name: string
  notes: string | null
  itemCount: number
}

export type TemplateItemRow = {
  id: string
  exerciseId: string
  exerciseName: string
  category: string
  position: number
  groupLabel: string | null
  sets: number
  reps: string | null
  weight: string | null
  restSeconds: number | null
  /** E-P-C-P, stored "3-1-X-0" (O9 step 1, 20261119000001). */
  tempo: string | null
  /** Percent of the client's max — 72.5, not 0.725. */
  intensityPct: number | null
  /** Target RPE, in half points. */
  rpe: number | null
  /** O9: how a progression treats the row — the tables' numbers, or lighter with more reps. */
  tier: 'primary' | 'accessory'
  notes: string | null
}

export type AssignmentRow = {
  id: string
  clientId: string
  clientName: string | null
  title: string
  scheduledOn: string | null
  status: string
  itemCount: number
}

// Templates with a count, so the list can say "6 exercises" without loading every item.
export async function getTemplates(db: DB, tenantId: string): Promise<TemplateRow[]> {
  const { data } = await db
    .from('workout_templates')
    .select('id, name, notes, workout_template_items(count)')
    .eq('tenant_id', tenantId)
    // The library only. A program day's workout and a client's copy of one are workouts too
    // (20261012000001), but they belong to their program or client, not on this list.
    .eq('scope', 'library')
    .order('name')

  return (data ?? []).map((t) => ({
    id: t.id as string,
    name: t.name as string,
    notes: (t.notes ?? null) as string | null,
    // PostgREST returns an aggregate as [{ count }]; empty when the template has no items.
    itemCount:
      (Array.isArray(t.workout_template_items) ? t.workout_template_items[0]?.count : 0) ?? 0,
  }))
}

export async function getTemplateItems(db: DB, templateId: string): Promise<TemplateItemRow[]> {
  const { data } = await db
    .from('workout_template_items')
    .select(
      'id, exercise_id, position, group_label, sets, reps, weight, rest_seconds, tempo, intensity_pct, rpe, tier, notes, exercises(name, category)',
    )
    .eq('template_id', templateId)
    .order('position')

  return (data ?? []).map((i) => {
    const ex = (Array.isArray(i.exercises) ? i.exercises[0] : i.exercises) as
      | { name: string; category: string }
      | undefined
    return {
      id: i.id as string,
      exerciseId: i.exercise_id as string,
      exerciseName: ex?.name ?? 'Exercise',
      category: ex?.category ?? '',
      position: (i.position ?? 0) as number,
      groupLabel: (i.group_label ?? null) as string | null,
      sets: (i.sets ?? 3) as number,
      reps: (i.reps ?? null) as string | null,
      weight: (i.weight ?? null) as string | null,
      restSeconds: (i.rest_seconds ?? null) as number | null,
      tempo: (i.tempo ?? null) as string | null,
      // numeric columns: Number(), never arithmetic on what came over the wire.
      intensityPct: i.intensity_pct == null ? null : Number(i.intensity_pct),
      rpe: i.rpe == null ? null : Number(i.rpe),
      tier: (i.tier === 'accessory' ? 'accessory' : 'primary') as 'primary' | 'accessory',
      notes: (i.notes ?? null) as string | null,
    }
  })
}

export type LoggedSetRow = {
  id: string
  exerciseId: string
  clientSetId: string
  setNumber: number
  reps: number | null
  weightKg: number | null
  rpe: number | null
  setType: 'working' | 'warmup' | 'drop' | 'failure'
  completed: boolean
  performedAt: string
}

export async function getLoggedSets(db: DB, assignmentId: string): Promise<LoggedSetRow[]> {
  const { data } = await db
    .from('logged_sets')
    .select('id, exercise_id, client_set_id, set_number, reps, weight_kg, rpe, set_type, completed, performed_at')
    .eq('assignment_id', assignmentId)
    .order('set_number')

  return (data ?? []).map((s) => ({
    id: s.id as string,
    exerciseId: s.exercise_id as string,
    clientSetId: s.client_set_id as string,
    setNumber: (s.set_number ?? 1) as number,
    reps: s.reps === null ? null : Number(s.reps),
    // numeric comes back as a string from PostgREST; Number() here keeps the UI from
    // doing arithmetic on "62.50".
    weightKg: s.weight_kg === null ? null : Number(s.weight_kg),
    rpe: s.rpe === null ? null : Number(s.rpe),
    setType: (s.set_type ?? 'working') as LoggedSetRow['setType'],
    completed: !!s.completed,
    performedAt: s.performed_at as string,
  }))
}

export type LastSession = {
  /** When they last did this movement, ISO. */
  performedAt: string
  /** The sets they hit, in order. */
  sets: { reps: number | null; weightKg: number | null }[]
}

// What the client last did for each of these exercises, before the assignment they're
// currently in.
//
// This is the difference between a logbook and a training app: you cannot progressively
// overload if you can't see what you lifted last time. One query for every exercise on the
// screen (the history index is on tenant_id, exercise_id, performed_at desc), then grouped
// in memory — a query per exercise would be a round trip per exercise mid-workout.
export async function getLastSessions(
  db: DB,
  opts: { tenantId: string; clientId: string; exerciseIds: string[]; excludeAssignmentId: string },
): Promise<Record<string, LastSession>> {
  const out: Record<string, LastSession> = {}
  if (opts.exerciseIds.length === 0) return out

  const { data } = await db
    .from('logged_sets')
    .select('exercise_id, set_number, reps, weight_kg, performed_at, assignment_id, workout_assignments!inner(client_id)')
    .eq('tenant_id', opts.tenantId)
    .eq('workout_assignments.client_id', opts.clientId)
    .in('exercise_id', opts.exerciseIds)
    .neq('assignment_id', opts.excludeAssignmentId)
    .eq('completed', true)
    // Same rule as every other stat reader: a 45lb ramp-up is not what you did last time.
    // Without this the logger's "Last · …" line disagreed with the charts on the same data,
    // and a warm-up in the set also broke the compact "@ 135 lb" form.
    .neq('set_type', 'warmup')
    .order('performed_at', { ascending: false })
    .limit(400)

  // Rows arrive newest-first, so the FIRST assignment seen for an exercise is that
  // exercise's most recent session. Latch onto it and ignore every older one.
  const sessionFor = new Map<string, string>()
  const collected = new Map<string, { performedAt: string; sets: Map<number, { reps: number | null; weightKg: number | null }> }>()

  for (const row of data ?? []) {
    const exerciseId = row.exercise_id as string
    const assignmentId = row.assignment_id as string

    if (!sessionFor.has(exerciseId)) {
      sessionFor.set(exerciseId, assignmentId)
      collected.set(exerciseId, { performedAt: row.performed_at as string, sets: new Map() })
    }
    if (sessionFor.get(exerciseId) !== assignmentId) continue

    // Keyed by set_number so the sets come back in the order they were performed, which
    // the performed_at sort throws away.
    collected.get(exerciseId)!.sets.set((row.set_number ?? 1) as number, {
      reps: row.reps === null ? null : Number(row.reps),
      weightKg: row.weight_kg === null ? null : Number(row.weight_kg),
    })
  }

  for (const [exerciseId, v] of collected) {
    out[exerciseId] = {
      performedAt: v.performedAt,
      sets: [...v.sets.entries()].sort((a, b) => a[0] - b[0]).map(([, s]) => s),
    }
  }
  return out
}

/**
 * The client's estimated max for each exercise, in kg — what a row's intensity (% of max) is a
 * percentage OF. Worked out in SQL (`estimated_maxes`, 20261119000001): the best Epley estimate
 * from the last 90 days' working sets, never the workout on screen. RLS decides whose sets count.
 * Exercises they have no recent weighted set for are simply absent, and the player shows the
 * percentage and the RPE alone.
 */
export async function getEstimatedMaxes(
  db: DB,
  opts: { tenantId: string; clientId: string; exerciseIds: string[]; excludeAssignmentId: string },
): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  if (opts.exerciseIds.length === 0) return out
  const { data } = await db.rpc('estimated_maxes', {
    _tenant: opts.tenantId,
    _client: opts.clientId,
    _exercises: opts.exerciseIds,
    _exclude_assignment: opts.excludeAssignmentId,
  })
  for (const r of (data ?? []) as { exercise_id: string; max_kg: number | string | null }[]) {
    if (r.max_kg != null) out[r.exercise_id] = Number(r.max_kg)
  }
  return out
}

export type AssignmentDetail = {
  id: string
  tenantId: string
  clientId: string
  clientName: string | null
  templateId: string | null
  /** Whose workout it points at: a shared library one, or this client's own copy (a program's). */
  templateScope: 'library' | 'program' | 'client' | null
  title: string
  scheduledOn: string | null
  status: string
  clientNote: string | null
  trainerNote: string | null
}

export async function getAssignment(db: DB, id: string): Promise<AssignmentDetail | null> {
  const { data } = await db
    .from('workout_assignments')
    .select(
      'id, tenant_id, client_id, template_id, title, scheduled_on, status, client_note, trainer_note, workout_templates(scope)',
    )
    .eq('id', id)
    .maybeSingle()
  if (!data) return null

  const { data: profile } = await db
    .from('profiles')
    .select('full_name, email')
    .eq('id', data.client_id)
    .maybeSingle()

  return {
    id: data.id as string,
    tenantId: data.tenant_id as string,
    clientId: data.client_id as string,
    clientName: (profile?.full_name ?? profile?.email ?? null) as string | null,
    templateId: (data.template_id ?? null) as string | null,
    templateScope:
      ((Array.isArray(data.workout_templates) ? data.workout_templates[0] : data.workout_templates) as
        | { scope: AssignmentDetail['templateScope'] }
        | null
        | undefined)?.scope ?? null,
    title: data.title as string,
    scheduledOn: (data.scheduled_on ?? null) as string | null,
    status: data.status as string,
    clientNote: (data.client_note ?? null) as string | null,
    trainerNote: (data.trainer_note ?? null) as string | null,
  }
}

// Items for several templates in ONE round trip, grouped by template. Same reasoning as
// getQuestionsByForm: a query per template is a round trip per template, on a screen the
// trainer lives in.
export async function getTemplateItemsByTemplate(
  db: DB,
  templateIds: string[],
): Promise<Record<string, TemplateItemRow[]>> {
  const grouped: Record<string, TemplateItemRow[]> = {}
  for (const id of templateIds) grouped[id] = []
  if (templateIds.length === 0) return grouped

  const { data } = await db
    .from('workout_template_items')
    .select(
      'id, template_id, exercise_id, position, group_label, sets, reps, weight, rest_seconds, tempo, intensity_pct, rpe, tier, notes, exercises(name, category)',
    )
    .in('template_id', templateIds)
    .order('position')

  for (const i of data ?? []) {
    const templateId = i.template_id as string
    if (!grouped[templateId]) continue
    const ex = (Array.isArray(i.exercises) ? i.exercises[0] : i.exercises) as
      | { name: string; category: string }
      | undefined
    grouped[templateId].push({
      id: i.id as string,
      exerciseId: i.exercise_id as string,
      exerciseName: ex?.name ?? 'Exercise',
      category: ex?.category ?? '',
      position: (i.position ?? 0) as number,
      groupLabel: (i.group_label ?? null) as string | null,
      sets: (i.sets ?? 3) as number,
      reps: (i.reps ?? null) as string | null,
      weight: (i.weight ?? null) as string | null,
      restSeconds: (i.rest_seconds ?? null) as number | null,
      tempo: (i.tempo ?? null) as string | null,
      // numeric columns: Number(), never arithmetic on what came over the wire.
      intensityPct: i.intensity_pct == null ? null : Number(i.intensity_pct),
      rpe: i.rpe == null ? null : Number(i.rpe),
      tier: (i.tier === 'accessory' ? 'accessory' : 'primary') as 'primary' | 'accessory',
      notes: (i.notes ?? null) as string | null,
    })
  }
  return grouped
}

// Assignments. RLS scopes this: a client sees their own (and their dependents'), staff see
// the whole tenant — so the same call serves both dashboards.
export async function getAssignments(
  db: DB,
  tenantId: string,
  opts: { clientId?: string; limit?: number; excludePrograms?: boolean } = {},
): Promise<AssignmentRow[]> {
  let q = db
    .from('workout_assignments')
    .select('id, client_id, title, scheduled_on, status, workout_templates(workout_template_items(count))')
    .eq('tenant_id', tenantId)
    .order('scheduled_on', { ascending: false, nullsFirst: false })
    .limit(opts.limit ?? 50)
  if (opts.clientId) q = q.eq('client_id', opts.clientId)
  // A program puts weeks of dated workouts in at once; a "recently assigned" list sorted by date
  // would be nothing but its last weeks. Programs are listed on their own page instead.
  if (opts.excludePrograms) q = q.is('client_program_id', null)

  const { data } = await q
  const rows = data ?? []
  if (rows.length === 0) return []

  const { data: profs } = await db
    .from('profiles')
    .select('id, full_name, email')
    .in('id', [...new Set(rows.map((r) => r.client_id))])
  const byId = new Map((profs ?? []).map((p) => [p.id, p]))

  return rows.map((r) => {
    const tpl = (Array.isArray(r.workout_templates) ? r.workout_templates[0] : r.workout_templates) as
      | { workout_template_items?: { count: number }[] }
      | undefined
    const p = byId.get(r.client_id)
    return {
      id: r.id as string,
      clientId: r.client_id as string,
      clientName: (p?.full_name ?? p?.email ?? null) as string | null,
      title: r.title as string,
      scheduledOn: (r.scheduled_on ?? null) as string | null,
      status: r.status as string,
      itemCount: tpl?.workout_template_items?.[0]?.count ?? 0,
    }
  })
}
