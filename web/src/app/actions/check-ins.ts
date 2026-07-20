'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { notifyCheckInReply, notifyCheckInSubmitted } from '@/lib/notifications'
import { isTenantClient, tenantToday, type QuestionType } from '@/lib/check-in-data'

export type ActionState = { error?: string; ok?: string } | undefined

const QUESTION_TYPES: QuestionType[] = ['text', 'number', 'scale', 'yes_no', 'photo']

async function requireCoach() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return null
  return ctx
}

function refresh(id?: string) {
  revalidatePath('/dashboard/check-ins')
  if (id) revalidatePath(`/dashboard/check-ins/${id}`)
  revalidatePath('/dashboard')
}

// --- forms -----------------------------------------------------------------

export async function createForm(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build check-in forms.' }

  const name = String(formData.get('name') ?? '').trim()
  if (!name) return { error: 'Give the form a name.' }

  const supabase = await createClient()
  const { error } = await supabase.from('check_in_forms').insert({
    tenant_id: ctx.active.tenant_id,
    name,
    description: String(formData.get('description') ?? '').trim() || null,
    created_by: ctx.profileId,
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: `${name} created.` }
}

export async function deleteForm(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can change check-in forms.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing form.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('check_in_forms')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That form no longer exists.' }

  refresh()
  return { ok: 'Form deleted.' }
}

export async function addQuestion(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build check-in forms.' }

  const formId = String(formData.get('formId') ?? '')
  const prompt = String(formData.get('prompt') ?? '').trim()
  const type = String(formData.get('type') ?? 'text') as QuestionType
  if (!formId) return { error: 'Missing form.' }
  if (!prompt) return { error: 'Write the question.' }
  if (!QUESTION_TYPES.includes(type)) return { error: 'Unknown question type.' }

  const supabase = await createClient()
  const { data: last } = await supabase
    .from('check_in_questions')
    .select('position')
    .eq('form_id', formId)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle()

  // Scale questions carry their bounds; everything else ignores them.
  const config =
    type === 'scale'
      ? { min: Number(formData.get('min') ?? 1) || 1, max: Number(formData.get('max') ?? 10) || 10 }
      : type === 'number'
        ? { unit: String(formData.get('unit') ?? '').trim() || undefined }
        : {}

  const { error } = await supabase.from('check_in_questions').insert({
    tenant_id: ctx.active.tenant_id,
    form_id: formId,
    position: (last?.position ?? -1) + 1,
    prompt,
    type,
    required: formData.get('required') === 'on',
    config,
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Question added.' }
}

export async function removeQuestion(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can build check-in forms.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing question.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('check_in_questions')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That question is already gone.' }

  refresh()
  return { ok: 'Removed.' }
}

// --- schedules -------------------------------------------------------------

export async function setSchedule(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can schedule check-ins.' }

  const formId = String(formData.get('formId') ?? '')
  const clientId = String(formData.get('clientId') ?? '')
  if (!formId) return { error: 'Pick a form.' }
  if (!clientId) return { error: 'Pick a client.' }

  const weekdays = formData
    .getAll('weekdays')
    .map((d) => Number(d))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  if (weekdays.length === 0) return { error: 'Pick at least one day.' }

  const supabase = await createClient()
  if (!(await isTenantClient(supabase, ctx.active.tenant_id, clientId))) {
    return { error: 'That client is not on your roster.' }
  }

  // starts_on explicitly, not the column's current_date default: that default is UTC, so a
  // trainer setting up a schedule on a weekday evening would have it start tomorrow and
  // the client would see nothing due tonight.
  const { error } = await supabase.from('check_in_schedules').upsert(
    {
      tenant_id: ctx.active.tenant_id,
      form_id: formId,
      client_id: clientId,
      weekdays,
      starts_on: await tenantToday(supabase, ctx.active.tenant_id),
      is_active: true,
    },
    { onConflict: 'form_id,client_id' },
  )
  if (error) return { error: error.message }

  // Materialise straight away so the client sees their first check-in without waiting for
  // tomorrow's cron.
  await supabase.rpc('materialize_check_ins', { _tenant: ctx.active.tenant_id })

  refresh()
  return { ok: 'Schedule saved.' }
}

export async function deleteSchedule(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can change schedules.' }
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing schedule.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('check_in_schedules')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'That schedule is already gone.' }

  refresh()
  return { ok: 'Schedule removed.' }
}

// --- submission ------------------------------------------------------------

export type AnswerInput = {
  questionId: string
  prompt: string
  type: QuestionType
  position: number
  textValue?: string | null
  numberValue?: number | null
  boolValue?: boolean | null
  photoPath?: string | null
}

// Save answers and mark the check-in submitted. Answers upsert on (check_in_id,
// question_id) so a client can revise before the trainer reviews without duplicating rows.
export async function submitCheckIn(
  checkInId: string,
  answers: AnswerInput[],
): Promise<{ error?: string; ok?: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'Sign in first.' }

  const supabase = await createClient()
  const { data: checkIn } = await supabase
    .from('check_ins')
    .select('id, tenant_id, client_id, title, status, form_id')
    .eq('id', checkInId)
    .maybeSingle()
  if (!checkIn) return { error: 'Check-in not found.' }
  if (checkIn.status === 'reviewed') return { error: 'Your trainer has already reviewed this.' }
  if (!checkIn.form_id) return { error: 'This check-in’s form was removed.' }

  // The QUESTION comes from the server, only the ANSWER comes from the client.
  //
  // prompt/type/position are denormalised onto each answer so history survives a form
  // edit — which means they are what the trainer reads back. Copying them from the request
  // would let a client author the question shown beside their own answer. Same reason
  // question_id is looked up rather than trusted: it must belong to THIS check-in's form.
  const { data: questionRows } = await supabase
    .from('check_in_questions')
    .select('id, prompt, type, position')
    .eq('form_id', checkIn.form_id)
  const questions = new Map(
    (questionRows ?? []).map((q) => [
      q.id as string,
      { prompt: q.prompt as string, type: q.type as QuestionType, position: (q.position ?? 0) as number },
    ]),
  )

  const rows = answers
    .filter((a) => questions.has(a.questionId))
    .map((a) => {
      const q = questions.get(a.questionId)!
      return {
        tenant_id: checkIn.tenant_id,
        check_in_id: checkInId,
        question_id: a.questionId,
        prompt: q.prompt,
        type: q.type,
        position: q.position,
        // Each value column is only accepted for the type the question actually is, so a
        // text answer cannot be smuggled into a photo question's photo_path.
        text_value: q.type === 'text' ? (a.textValue ?? null) : null,
        number_value: q.type === 'number' || q.type === 'scale' ? (a.numberValue ?? null) : null,
        bool_value: q.type === 'yes_no' ? (a.boolValue ?? null) : null,
        photo_path: q.type === 'photo' ? (a.photoPath ?? null) : null,
      }
    })

  if (rows.length > 0) {
    const { error } = await supabase
      .from('check_in_answers')
      .upsert(rows, { onConflict: 'check_in_id,question_id' })
    if (error) return { error: error.message }
  }

  // A past-due check-in stays 'missed' — the answers are kept, but the compliance record
  // is not rewritten. Attempting the status change would be rejected by the DB trigger
  // anyway; handling it here turns a raw constraint error into an honest message, and
  // means the client's work is never thrown away just because they were late.
  const late = checkIn.status === 'missed'
  if (!late) {
    const { error: statusErr } = await supabase
      .from('check_ins')
      .update({ status: 'submitted', submitted_at: new Date().toISOString() })
      .eq('id', checkInId)
    if (statusErr) return { error: statusErr.message }
  }

  // Tell the trainers. Best-effort by construction — a notification that fails must not
  // lose the submission the client just spent five minutes on.
  await notifyCheckInSubmitted({
    tenantId: checkIn.tenant_id as string,
    clientId: checkIn.client_id as string,
    checkInId,
    title: checkIn.title as string,
  })

  refresh(checkInId)
  return {
    ok: late
      ? 'Sent. This one was past due, so it stays marked missed.'
      : 'Check-in sent.',
  }
}

// Upload a progress photo and return its storage path.
//
// The path is built SERVER-SIDE from the check-in's real tenant and client — never from
// anything the browser sent. The storage policies key off those first two segments, so
// letting the client name its own path would be handing it the authorisation decision.
export async function uploadCheckInPhoto(
  checkInId: string,
  questionId: string,
  file: File,
): Promise<{ path?: string; error?: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'Sign in first.' }
  if (!file || file.size === 0) return { error: 'No photo selected.' }
  if (file.size > 10 * 1024 * 1024) return { error: 'Photo must be under 10 MB.' }

  const supabase = await createClient()
  const { data: checkIn } = await supabase
    .from('check_ins')
    .select('id, tenant_id, client_id')
    .eq('id', checkInId)
    .maybeSingle()
  if (!checkIn) return { error: 'Check-in not found.' }

  const path = `${checkIn.tenant_id}/${checkIn.client_id}/${checkInId}/${questionId}`
  const { error } = await supabase.storage
    .from('check-in-photos')
    .upload(path, file, { upsert: true, contentType: file.type })
  if (error) return { error: error.message }

  return { path }
}

// --- timeline --------------------------------------------------------------

export async function postMessage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'Sign in first.' }

  const checkInId = String(formData.get('checkInId') ?? '')
  const body = String(formData.get('body') ?? '').trim()
  if (!checkInId) return { error: 'Missing check-in.' }
  if (!body) return { error: 'Write something first.' }

  const supabase = await createClient()
  const { data: checkIn } = await supabase
    .from('check_ins')
    .select('id, tenant_id, client_id, title')
    .eq('id', checkInId)
    .maybeSingle()
  if (!checkIn) return { error: 'Check-in not found.' }

  const { error } = await supabase.from('check_in_messages').insert({
    tenant_id: checkIn.tenant_id,
    check_in_id: checkInId,
    author_id: ctx.profileId,
    body,
  })
  if (error) return { error: error.message }

  // A trainer's reply is the thing the client is waiting for, so it moves the check-in to
  // reviewed and notifies them. A client's own follow-up does neither.
  if (ctx.isCoach) {
    await supabase
      .from('check_ins')
      .update({ status: 'reviewed', reviewed_at: new Date().toISOString() })
      .eq('id', checkInId)
      .in('status', ['submitted', 'reviewed'])

    await notifyCheckInReply({
      tenantId: checkIn.tenant_id as string,
      clientId: checkIn.client_id as string,
      checkInId,
      title: checkIn.title as string,
    })
  }

  refresh(checkInId)
  return { ok: 'Sent.' }
}
