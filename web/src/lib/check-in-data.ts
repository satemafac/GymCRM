import type { createClient } from '@/lib/supabase/server'

type DB = Awaited<ReturnType<typeof createClient>>

export type QuestionType = 'text' | 'number' | 'scale' | 'yes_no' | 'photo'

export type FormRow = {
  id: string
  name: string
  description: string | null
  isActive: boolean
  questionCount: number
}

export type QuestionRow = {
  id: string
  formId: string
  position: number
  prompt: string
  type: QuestionType
  required: boolean
  config: { min?: number; max?: number; unit?: string }
}

export type ScheduleRow = {
  id: string
  formId: string
  formName: string
  clientId: string
  clientName: string | null
  weekdays: number[]
  isActive: boolean
}

export type CheckInRow = {
  id: string
  /** Null once the form has been deleted — the answers survive, the form doesn't. */
  formId: string | null
  clientId: string
  clientName: string | null
  title: string
  dueOn: string
  status: 'pending' | 'submitted' | 'reviewed' | 'missed'
  submittedAt: string | null
  replyCount: number
  /** When the trainer cleared it from Overdue (O23) — only ever set on a missed one. */
  dismissedAt: string | null
}

export type AnswerRow = {
  id: string
  questionId: string | null
  prompt: string
  type: QuestionType
  position: number
  textValue: string | null
  numberValue: number | null
  boolValue: boolean | null
  photoPath: string | null
}

export type MessageRow = {
  id: string
  authorId: string
  authorName: string | null
  body: string
  createdAt: string
}

// Is this profile an active client of this tenant?
//
// Staff-only RLS policies check that the CALLER is staff of the tenant they named — they
// say nothing about the target. Without this, a trainer could assign work to any profile
// id, pushing rows onto a stranger's dashboard (tenant creation is self-service, so
// "trainer" is not a trusted role across tenants).
export async function isTenantClient(db: DB, tenantId: string, clientId: string): Promise<boolean> {
  const { data } = await db
    .from('tenant_members')
    .select('user_id')
    .eq('tenant_id', tenantId)
    .eq('user_id', clientId)
    .eq('status', 'active')
    .maybeSingle()
  return !!data
}

// Today's calendar date where the tenant coaches. Everything date-shaped in check-ins has
// to agree on this: Supabase runs in UTC, so for an Eastern studio a bare current_date is
// already tomorrow from 8pm local — which silently pushed a new schedule's first check-in
// out by a day and made "nothing due today" the normal evening experience.
export async function tenantToday(db: DB, tenantId: string): Promise<string> {
  const { data } = await db
    .from('locations')
    .select('timezone')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('created_at')
    .limit(1)
    .maybeSingle()

  return new Intl.DateTimeFormat('en-CA', {
    timeZone: (data?.timezone as string) || 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export async function getForms(db: DB, tenantId: string): Promise<FormRow[]> {
  const { data } = await db
    .from('check_in_forms')
    .select('id, name, description, is_active, check_in_questions(count)')
    .eq('tenant_id', tenantId)
    .order('name')

  return (data ?? []).map((f) => ({
    id: f.id as string,
    name: f.name as string,
    description: (f.description ?? null) as string | null,
    isActive: !!f.is_active,
    questionCount:
      (Array.isArray(f.check_in_questions) ? f.check_in_questions[0]?.count : 0) ?? 0,
  }))
}

export async function getQuestions(db: DB, formId: string): Promise<QuestionRow[]> {
  const { data } = await db
    .from('check_in_questions')
    .select('id, form_id, position, prompt, type, required, config')
    .eq('form_id', formId)
    .order('position')

  return (data ?? []).map((q) => ({
    id: q.id as string,
    formId: q.form_id as string,
    position: (q.position ?? 0) as number,
    prompt: q.prompt as string,
    type: q.type as QuestionType,
    required: !!q.required,
    config: (q.config ?? {}) as QuestionRow['config'],
  }))
}

// Questions for several forms in ONE round trip, grouped by form.
//
// The page previously issued a query per form. That is a round trip to Supabase for every
// form the trainer owns, on every navigation to the tab — cheap at three forms, linearly
// worse at thirty, and paid on a screen the trainer opens constantly.
export async function getQuestionsByForm(
  db: DB,
  formIds: string[],
): Promise<Record<string, QuestionRow[]>> {
  const grouped: Record<string, QuestionRow[]> = {}
  for (const id of formIds) grouped[id] = []
  if (formIds.length === 0) return grouped

  const { data } = await db
    .from('check_in_questions')
    .select('id, form_id, position, prompt, type, required, config')
    .in('form_id', formIds)
    .order('position')

  for (const q of data ?? []) {
    const formId = q.form_id as string
    // Defensive: a row for a form we didn't ask about would otherwise create a stray key.
    if (!grouped[formId]) continue
    grouped[formId].push({
      id: q.id as string,
      formId,
      position: (q.position ?? 0) as number,
      prompt: q.prompt as string,
      type: q.type as QuestionType,
      required: !!q.required,
      config: (q.config ?? {}) as QuestionRow['config'],
    })
  }
  return grouped
}

export async function getSchedules(db: DB, tenantId: string): Promise<ScheduleRow[]> {
  const { data } = await db
    .from('check_in_schedules')
    .select('id, form_id, client_id, weekdays, is_active, check_in_forms(name)')
    .eq('tenant_id', tenantId)
  const rows = data ?? []
  if (rows.length === 0) return []

  const names = await profileNames(
    db,
    rows.map((r) => r.client_id as string),
  )

  return rows.map((r) => {
    const form = (Array.isArray(r.check_in_forms) ? r.check_in_forms[0] : r.check_in_forms) as
      | { name: string }
      | undefined
    return {
      id: r.id as string,
      formId: r.form_id as string,
      formName: form?.name ?? 'Check-in',
      clientId: r.client_id as string,
      clientName: names.get(r.client_id as string) ?? null,
      weekdays: ((r.weekdays ?? []) as number[]).slice().sort((a, b) => a - b),
      isActive: !!r.is_active,
    }
  })
}

// Names for a set of profile ids. Its own round trip rather than a join, because PostgREST
// can't embed profiles twice from one row and the set is always small.
async function profileNames(db: DB, ids: string[]): Promise<Map<string, string | null>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const { data } = await db.from('profiles').select('id, full_name, email').in('id', unique)
  return new Map(
    ((data ?? []) as { id: string; full_name: string | null; email: string | null }[]).map((p) => [
      p.id,
      p.full_name ?? p.email ?? null,
    ]),
  )
}

export async function getCheckIns(
  db: DB,
  tenantId: string,
  opts: { clientId?: string; limit?: number } = {},
): Promise<CheckInRow[]> {
  let q = db
    .from('check_ins')
    .select('id, form_id, client_id, title, due_on, status, submitted_at, dismissed_at, check_in_messages(count)')
    .eq('tenant_id', tenantId)
    .order('due_on', { ascending: false })
    .limit(opts.limit ?? 60)
  if (opts.clientId) q = q.eq('client_id', opts.clientId)

  const { data } = await q
  const rows = data ?? []
  if (rows.length === 0) return []

  const names = await profileNames(
    db,
    rows.map((r) => r.client_id as string),
  )

  return rows.map((r) => ({
    id: r.id as string,
    formId: (r.form_id ?? null) as string | null,
    clientId: r.client_id as string,
    clientName: names.get(r.client_id as string) ?? null,
    title: r.title as string,
    dueOn: r.due_on as string,
    status: r.status as CheckInRow['status'],
    submittedAt: (r.submitted_at ?? null) as string | null,
    replyCount:
      (Array.isArray(r.check_in_messages) ? r.check_in_messages[0]?.count : 0) ?? 0,
    dismissedAt: (r.dismissed_at ?? null) as string | null,
  }))
}

export async function getCheckIn(db: DB, id: string): Promise<CheckInRow | null> {
  const { data } = await db
    .from('check_ins')
    .select('id, form_id, client_id, title, due_on, status, submitted_at, dismissed_at')
    .eq('id', id)
    .maybeSingle()
  if (!data) return null

  const names = await profileNames(db, [data.client_id as string])
  return {
    id: data.id as string,
    formId: (data.form_id ?? null) as string | null,
    clientId: data.client_id as string,
    clientName: names.get(data.client_id as string) ?? null,
    title: data.title as string,
    dueOn: data.due_on as string,
    status: data.status as CheckInRow['status'],
    submittedAt: (data.submitted_at ?? null) as string | null,
    replyCount: 0,
    dismissedAt: (data.dismissed_at ?? null) as string | null,
  }
}

export async function getAnswers(db: DB, checkInId: string): Promise<AnswerRow[]> {
  const { data } = await db
    .from('check_in_answers')
    .select('id, question_id, prompt, type, position, text_value, number_value, bool_value, photo_path')
    .eq('check_in_id', checkInId)
    .order('position')

  return (data ?? []).map((a) => ({
    id: a.id as string,
    questionId: (a.question_id ?? null) as string | null,
    prompt: a.prompt as string,
    type: a.type as QuestionType,
    position: (a.position ?? 0) as number,
    textValue: (a.text_value ?? null) as string | null,
    numberValue: a.number_value === null ? null : Number(a.number_value),
    boolValue: a.bool_value === null ? null : !!a.bool_value,
    photoPath: (a.photo_path ?? null) as string | null,
  }))
}

export async function getMessages(db: DB, checkInId: string): Promise<MessageRow[]> {
  const { data } = await db
    .from('check_in_messages')
    .select('id, author_id, body, created_at')
    .eq('check_in_id', checkInId)
    .order('created_at')
  const rows = data ?? []
  if (rows.length === 0) return []

  const names = await profileNames(
    db,
    rows.map((r) => r.author_id as string),
  )

  return rows.map((m) => ({
    id: m.id as string,
    authorId: m.author_id as string,
    authorName: names.get(m.author_id as string) ?? null,
    body: m.body as string,
    createdAt: m.created_at as string,
  }))
}

// Signed URLs for progress photos. The bucket is private, so a path is useless on its own —
// this is the only way an <img> can render one, and the link dies after the TTL.
export async function signPhotos(
  db: DB,
  paths: string[],
  ttlSeconds = 600,
): Promise<Map<string, string>> {
  const clean = paths.filter(Boolean)
  if (clean.length === 0) return new Map()
  const { data } = await db.storage.from('check-in-photos').createSignedUrls(clean, ttlSeconds)
  return new Map(
    (data ?? [])
      .filter((d) => d.signedUrl && d.path)
      .map((d) => [d.path as string, d.signedUrl as string]),
  )
}

export type MetricSeries = {
  /** The question as the trainer worded it — this is the metric's name. */
  prompt: string
  unit: string | null
  points: { on: string; value: number }[]
}

export type ProgressPhoto = {
  checkInId: string
  on: string
  prompt: string
  path: string
}

export type Progress = {
  metrics: MetricSeries[]
  photos: ProgressPhoto[]
}

// Everything a client has tracked over time, derived from their submitted check-ins.
//
// Deliberately NOT hard-coded to bodyweight. The trainer defines the questions, so whatever
// numbers they decided to ask for — weight, sleep hours, resting heart rate — become
// trends automatically. A `metric: 'bodyweight'` marker column would have meant a migration
// AND the trainer remembering to set it; grouping by prompt costs neither and covers more.
export async function getProgress(
  db: DB,
  tenantId: string,
  clientId: string,
): Promise<Progress> {
  const { data: checkIns } = await db
    .from('check_ins')
    .select('id, due_on, status')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .in('status', ['submitted', 'reviewed'])
    .order('due_on')

  const rows = checkIns ?? []
  if (rows.length === 0) return { metrics: [], photos: [] }

  const dueById = new Map(rows.map((c) => [c.id as string, c.due_on as string]))
  const { data: answers } = await db
    .from('check_in_answers')
    .select('check_in_id, prompt, type, number_value, photo_path, position')
    .in(
      'check_in_id',
      rows.map((c) => c.id),
    )
    .order('position')

  const byPrompt = new Map<string, MetricSeries>()
  const photos: ProgressPhoto[] = []

  for (const a of answers ?? []) {
    const on = dueById.get(a.check_in_id as string)
    if (!on) continue

    if (a.type === 'photo' && a.photo_path) {
      photos.push({
        checkInId: a.check_in_id as string,
        on,
        prompt: a.prompt as string,
        path: a.photo_path as string,
      })
      continue
    }
    // Scales are 1-10 opinions, not measurements — charting them beside bodyweight would
    // imply a comparability that isn't there.
    if (a.type !== 'number' || a.number_value === null) continue

    const prompt = a.prompt as string
    const series = byPrompt.get(prompt) ?? { prompt, unit: null, points: [] }
    series.points.push({ on, value: Number(a.number_value) })
    byPrompt.set(prompt, series)
  }

  // Newest photo first — the most recent one is the one anybody opens this for.
  photos.sort((x, y) => y.on.localeCompare(x.on))

  // Points MUST be sorted by date, not by the order the answers came back. The answer query
  // is ordered by `position` (the question's place in the form), so without this a series
  // is plotted in question order — which drew a zigzag through data that actually declined
  // monotonically, and put the wrong values on the first/last labels. Caught by looking at
  // the chart against known seed data; no type would have flagged it.
  for (const m of byPrompt.values()) {
    m.points.sort((x, y) => x.on.localeCompare(y.on))
  }

  return {
    // A single point isn't a trend; it's a reading. Needs at least two to say anything.
    metrics: [...byPrompt.values()].filter((m) => m.points.length >= 2),
    photos,
  }
}

export type ComplianceRow = {
  clientId: string
  clientName: string | null
  submitted: number
  missed: number
  pending: number
}

// Per-client submission record over a window. Drives the trainer's "who's overdue" view,
// which is the whole point of materialising instances rather than counting submissions.
export function summariseCompliance(checkIns: CheckInRow[]): ComplianceRow[] {
  const by = new Map<string, ComplianceRow>()
  for (const c of checkIns) {
    const row = by.get(c.clientId) ?? {
      clientId: c.clientId,
      clientName: c.clientName,
      submitted: 0,
      missed: 0,
      pending: 0,
    }
    if (c.status === 'submitted' || c.status === 'reviewed') row.submitted++
    else if (c.status === 'missed') row.missed++
    else row.pending++
    by.set(c.clientId, row)
  }
  return [...by.values()].sort((a, b) => b.missed - a.missed)
}
