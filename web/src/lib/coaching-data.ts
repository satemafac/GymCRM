import type { createClient } from '@/lib/supabase/server'

type DB = Awaited<ReturnType<typeof createClient>>

export type ExerciseRow = {
  id: string
  name: string
  category: string
  videoUrl: string | null
  notes: string | null
  isSeeded: boolean
  isActive: boolean
}

// The tenant's library. RLS already scopes reads to members, so the tenant filter here is
// just an index hit rather than a security boundary.
export async function getExercises(db: DB, tenantId: string): Promise<ExerciseRow[]> {
  const { data } = await db
    .from('exercises')
    .select('id, name, category, video_url, notes, is_seeded, is_active')
    .eq('tenant_id', tenantId)
    .order('category', { ascending: true })
    .order('name', { ascending: true })

  return (data ?? []).map((e) => ({
    id: e.id as string,
    name: e.name as string,
    category: e.category as string,
    videoUrl: (e.video_url ?? null) as string | null,
    notes: (e.notes ?? null) as string | null,
    isSeeded: !!e.is_seeded,
    isActive: !!e.is_active,
  }))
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
      'id, exercise_id, position, group_label, sets, reps, weight, rest_seconds, notes, exercises(name, category)',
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
  completed: boolean
  performedAt: string
}

export async function getLoggedSets(db: DB, assignmentId: string): Promise<LoggedSetRow[]> {
  const { data } = await db
    .from('logged_sets')
    .select('id, exercise_id, client_set_id, set_number, reps, weight_kg, completed, performed_at')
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
    completed: !!s.completed,
    performedAt: s.performed_at as string,
  }))
}

export type AssignmentDetail = {
  id: string
  tenantId: string
  clientId: string
  clientName: string | null
  templateId: string | null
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
      'id, tenant_id, client_id, template_id, title, scheduled_on, status, client_note, trainer_note',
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
      'id, template_id, exercise_id, position, group_label, sets, reps, weight, rest_seconds, notes, exercises(name, category)',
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
  opts: { clientId?: string; limit?: number } = {},
): Promise<AssignmentRow[]> {
  let q = db
    .from('workout_assignments')
    .select('id, client_id, title, scheduled_on, status, workout_templates(workout_template_items(count))')
    .eq('tenant_id', tenantId)
    .order('scheduled_on', { ascending: false, nullsFirst: false })
    .limit(opts.limit ?? 50)
  if (opts.clientId) q = q.eq('client_id', opts.clientId)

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
