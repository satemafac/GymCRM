// Proves the check-in boundary:
//   - only staff author forms/questions/schedules; clients read them
//   - materialisation is idempotent and respects the weekday cadence
//   - a client answers only their OWN check-in; a guardian answers for a dependent
//   - nobody reads another client's answers or photos
//   - the thread is two-way, but you may only post AS yourself
//   - past-due pending check-ins become 'missed'; submitted ones are left alone
import { createClient } from '@supabase/supabase-js'

const URL = 'http://127.0.0.1:54321'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
const mk = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0,
  fail = 0
const ok = (l, c) => {
  if (c) pass++
  else fail++
  console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`)
}

// Dates must be read in the TENANT's timezone, which is what materialize_check_ins uses.
// toISOString() would give the UTC date — and for an Eastern studio those differ for four
// hours every evening, which is the exact bug this suite exists to catch.
const TZ = 'America/New_York'
const isoIn = (d) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
const iso = (d) => isoIn(d)
const daysAgo = (n) => isoIn(new Date(Date.now() - n * 86_400_000))

async function run() {
  const client = mk(),
    trainer = mk()
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({
    email: 'trainer@untapped.dev',
    password: 'devpassword123',
  })

  const { data: t } = await admin
    .from('tenants')
    .select('id')
    .eq('slug', 'untapped-potential')
    .single()
  const tenantId = t.id
  const { data: cp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'client@untapped.dev')
    .single()

  // Clean slate. Check-ins go first and by their own titles: deleting a form KEEPS its check-ins
  // (history survives a deleted form — asserted below), so "check-ins cascade from the form",
  // which this used to rely on, left every run's behind on the seed client — 583 of them by
  // 2026-11-06 (505 "VERIFY Weekly", 39 "VERIFY Overdue", 39 "VERIFY Launder").
  const clearCheckIns = () => admin.from('check_ins').delete().eq('tenant_id', tenantId).like('title', 'VERIFY %')
  await clearCheckIns()
  await admin.from('check_in_forms').delete().like('name', 'VERIFY %')
  await admin.from('profiles').delete().eq('full_name', 'CheckIn Kid')
  await admin.from('profiles').delete().eq('full_name', 'VERIFY Stranger')

  // --- forms and questions -------------------------------------------------
  const { data: form, error: formErr } = await trainer
    .from('check_in_forms')
    .insert({ tenant_id: tenantId, name: 'VERIFY Weekly' })
    .select('id')
    .single()
  ok('trainer creates a check-in form', !formErr && !!form)

  const { error: clientFormErr } = await client
    .from('check_in_forms')
    .insert({ tenant_id: tenantId, name: 'VERIFY Forged' })
  ok('client CANNOT create a form', !!clientFormErr)

  const { data: clientSeesForm } = await client
    .from('check_in_forms')
    .select('id')
    .eq('id', form.id)
  ok('client CAN read the form (needs the questions)', (clientSeesForm ?? []).length === 1)

  const { data: q1 } = await trainer
    .from('check_in_questions')
    .insert({
      tenant_id: tenantId,
      form_id: form.id,
      position: 0,
      prompt: 'How was nutrition?',
      type: 'text',
      required: true,
    })
    .select('id')
    .single()
  const { data: q2 } = await trainer
    .from('check_in_questions')
    .insert({
      tenant_id: tenantId,
      form_id: form.id,
      position: 1,
      prompt: 'Bodyweight',
      type: 'number',
    })
    .select('id')
    .single()
  ok('trainer adds questions', !!q1 && !!q2)

  const { error: clientQErr } = await client.from('check_in_questions').insert({
    tenant_id: tenantId,
    form_id: form.id,
    position: 9,
    prompt: 'forged',
    type: 'text',
  })
  ok('client CANNOT add a question', !!clientQErr)

  // No 10-question cap (we beat Trainerize's). Prove it by adding 12 more.
  const bulk = Array.from({ length: 12 }, (_, i) => ({
    tenant_id: tenantId,
    form_id: form.id,
    position: 2 + i,
    prompt: `Extra ${i}`,
    type: 'text',
  }))
  const { error: bulkErr } = await trainer.from('check_in_questions').insert(bulk)
  const { count: qCount } = await admin
    .from('check_in_questions')
    .select('id', { count: 'exact', head: true })
    .eq('form_id', form.id)
  ok('no cap on questions per form (14 accepted)', !bulkErr && qCount === 14)

  // --- schedule + materialisation ------------------------------------------
  // Every weekday of the week, so the horizon always contains several due dates.
  const { error: schedErr } = await trainer.from('check_in_schedules').insert({
    tenant_id: tenantId,
    form_id: form.id,
    client_id: cp.id,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
  })
  ok('trainer schedules the form for a client', !schedErr)

  const { error: clientSchedErr } = await client.from('check_in_schedules').insert({
    tenant_id: tenantId,
    form_id: form.id,
    client_id: cp.id,
    weekdays: [1],
  })
  ok('client CANNOT schedule their own check-ins', !!clientSchedErr)

  const { data: made1 } = await trainer.rpc('materialize_check_ins', { _tenant: tenantId })
  ok('materialisation creates dated check-ins', (made1 ?? 0) > 0)

  const { data: made2 } = await trainer.rpc('materialize_check_ins', { _tenant: tenantId })
  ok('materialisation is idempotent (second run adds none)', made2 === 0)

  // Cadence: only the requested weekdays. Re-schedule to Mondays only and check.
  await admin.from('check_in_schedules').update({ weekdays: [1] }).eq('form_id', form.id)
  await admin.from('check_ins').delete().eq('form_id', form.id)
  await trainer.rpc('materialize_check_ins', { _tenant: tenantId })
  const { data: mondays } = await admin
    .from('check_ins')
    .select('due_on')
    .eq('form_id', form.id)
  const allMondays =
    (mondays ?? []).length > 0 &&
    mondays.every((r) => {
      const [y, m, d] = r.due_on.split('-').map(Number)
      return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 1
    })
  ok('cadence respected (Mondays only)', allMondays)

  // --- answering -----------------------------------------------------------
  const { data: mine } = await admin
    .from('check_ins')
    .select('id, tenant_id')
    .eq('form_id', form.id)
    .limit(1)
    .single()

  const { error: answerErr } = await client.from('check_in_answers').insert({
    tenant_id: mine.tenant_id,
    check_in_id: mine.id,
    question_id: q1.id,
    prompt: 'How was nutrition?',
    type: 'text',
    position: 0,
    text_value: 'Solid all week',
  })
  ok('client answers their own check-in', !answerErr)

  // Revising before review upserts rather than duplicating.
  await client.from('check_in_answers').upsert(
    {
      tenant_id: mine.tenant_id,
      check_in_id: mine.id,
      question_id: q1.id,
      prompt: 'How was nutrition?',
      type: 'text',
      position: 0,
      text_value: 'Actually two slip-ups',
    },
    { onConflict: 'check_in_id,question_id' },
  )
  const { data: revised } = await admin
    .from('check_in_answers')
    .select('id, text_value')
    .eq('check_in_id', mine.id)
  ok(
    'revising an answer overwrites in place',
    (revised ?? []).length === 1 && revised[0].text_value === 'Actually two slip-ups',
  )

  const { data: submitted } = await client
    .from('check_ins')
    .update({ status: 'submitted', submitted_at: new Date().toISOString() })
    .eq('id', mine.id)
    .select('id, status')
  ok('client marks their own check-in submitted', (submitted ?? [])[0]?.status === 'submitted')

  const { data: trainerReads } = await trainer
    .from('check_in_answers')
    .select('id')
    .eq('check_in_id', mine.id)
  ok("trainer CAN read their client's answers", (trainerReads ?? []).length === 1)

  // --- another client is invisible -----------------------------------------
  const { data: stranger } = await admin
    .from('profiles')
    .insert({ full_name: 'VERIFY Stranger' })
    .select('id')
    .single()
  const { data: strangerCheckIn } = await admin
    .from('check_ins')
    .insert({
      tenant_id: tenantId,
      form_id: form.id,
      client_id: stranger.id,
      title: 'VERIFY Stranger check-in',
      due_on: iso(new Date()),
    })
    .select('id')
    .single()
  await admin.from('check_in_answers').insert({
    tenant_id: tenantId,
    check_in_id: strangerCheckIn.id,
    question_id: q1.id,
    prompt: 'How was nutrition?',
    type: 'text',
    position: 0,
    text_value: 'private',
  })

  const { data: strangerVisible } = await client
    .from('check_ins')
    .select('id')
    .eq('id', strangerCheckIn.id)
  ok("client CANNOT see another client's check-in", (strangerVisible ?? []).length === 0)

  const { data: strangerAnswers } = await client
    .from('check_in_answers')
    .select('id')
    .eq('check_in_id', strangerCheckIn.id)
  ok("client CANNOT read another client's answers", (strangerAnswers ?? []).length === 0)

  const { error: strangerWriteErr } = await client.from('check_in_answers').insert({
    tenant_id: tenantId,
    check_in_id: strangerCheckIn.id,
    question_id: q2.id,
    prompt: 'Bodyweight',
    type: 'number',
    position: 1,
    number_value: 1,
  })
  ok("client CANNOT answer another client's check-in", !!strangerWriteErr)

  // --- guardian answers for a dependent ------------------------------------
  const { data: kid } = await client.rpc('add_dependent', {
    _tenant: tenantId,
    _full_name: 'CheckIn Kid',
  })
  const { data: kidCheckIn } = await admin
    .from('check_ins')
    .insert({
      tenant_id: tenantId,
      form_id: form.id,
      client_id: kid,
      title: 'VERIFY Kid check-in',
      due_on: iso(new Date()),
    })
    .select('id')
    .single()
  const { error: kidAnswerErr } = await client.from('check_in_answers').insert({
    tenant_id: tenantId,
    check_in_id: kidCheckIn.id,
    question_id: q1.id,
    prompt: 'How was nutrition?',
    type: 'text',
    position: 0,
    text_value: 'Kid ate well',
  })
  ok('guardian CAN answer for their dependent', !kidAnswerErr)

  // --- the thread ----------------------------------------------------------
  const { error: trainerMsgErr } = await trainer.from('check_in_messages').insert({
    tenant_id: tenantId,
    check_in_id: mine.id,
    author_id: (await admin.from('profiles').select('id').eq('email', 'trainer@untapped.dev').single())
      .data.id,
    body: 'Nice work — keep protein up.',
  })
  ok('trainer replies in the thread', !trainerMsgErr)

  const { error: clientMsgErr } = await client.from('check_in_messages').insert({
    tenant_id: tenantId,
    check_in_id: mine.id,
    author_id: cp.id,
    body: 'Will do.',
  })
  ok('client replies in the same thread', !clientMsgErr)

  // Posting as someone else is the impersonation case the policy exists for.
  const { error: forgedAuthorErr } = await client.from('check_in_messages').insert({
    tenant_id: tenantId,
    check_in_id: mine.id,
    author_id: stranger.id,
    body: 'not me',
  })
  ok('client CANNOT post as another person', !!forgedAuthorErr)

  const { data: clientThread } = await client
    .from('check_in_messages')
    .select('id')
    .eq('check_in_id', mine.id)
  ok('both sides read the whole thread', (clientThread ?? []).length === 2)

  const { data: tamper } = await client
    .from('check_in_messages')
    .update({ body: 'tampered' })
    .eq('check_in_id', mine.id)
    .neq('author_id', cp.id)
    .select('id')
  ok("client CANNOT edit the trainer's message", (tamper ?? []).length === 0)

  // --- overdue -------------------------------------------------------------
  const yesterday = daysAgo(1)
  const { data: overdue } = await admin
    .from('check_ins')
    .insert({
      tenant_id: tenantId,
      form_id: form.id,
      client_id: cp.id,
      title: 'VERIFY Overdue',
      due_on: yesterday,
      status: 'pending',
    })
    .select('id')
    .single()
  // A submitted-but-past-due one must NOT be relabelled.
  const { data: pastSubmitted } = await admin
    .from('check_ins')
    .insert({
      tenant_id: tenantId,
      form_id: form.id,
      client_id: kid,
      title: 'VERIFY Past submitted',
      due_on: yesterday,
      status: 'submitted',
    })
    .select('id')
    .single()

  await trainer.rpc('materialize_check_ins', { _tenant: tenantId })
  const { data: nowMissed } = await admin
    .from('check_ins')
    .select('status')
    .eq('id', overdue.id)
    .single()
  ok('past-due pending becomes missed', nowMissed.status === 'missed')

  const { data: stillSubmitted } = await admin
    .from('check_ins')
    .select('status')
    .eq('id', pastSubmitted.id)
    .single()
  ok('past-due SUBMITTED is left alone', stillSubmitted.status === 'submitted')

  // Today's check-in must survive materialisation. Supabase runs in UTC, so between 8pm
  // and midnight Eastern current_date is already tomorrow — using it would mark tonight's
  // check-in missed while the client was still filling it in.
  // Reuse the stranger's row, which was created for today above — (client, form, due date)
  // is unique, so inserting a second one for today would collide.
  await trainer.rpc('materialize_check_ins', { _tenant: tenantId })
  const { data: stillPending } = await admin
    .from('check_ins')
    .select('status, due_on')
    .eq('id', strangerCheckIn.id)
    .single()
  ok(
    "today's check-in is NOT marked missed (tenant-local date, not UTC)",
    stillPending.due_on === isoIn(new Date()) && stillPending.status === 'pending',
  )

  // --- staff moderation ----------------------------------------------------
  // The GRANT block always allowed authenticated UPDATE/DELETE on messages, but only
  // *_own policies existed — so a trainer could read an abusive message in their own gym's
  // thread and had no way to remove it.
  const { data: clientMsg } = await admin
    .from('check_in_messages')
    .insert({ tenant_id: tenantId, check_in_id: mine.id, author_id: cp.id, body: 'moderate me' })
    .select('id')
    .single()

  const { data: edited } = await trainer
    .from('check_in_messages')
    .update({ body: '[removed by trainer]' })
    .eq('id', clientMsg.id)
    .select('body')
  ok("trainer CAN moderate a client's message", (edited ?? [])[0]?.body === '[removed by trainer]')

  const { data: deleted } = await trainer
    .from('check_in_messages')
    .delete()
    .eq('id', clientMsg.id)
    .select('id')
  ok("trainer CAN delete a client's message", (deleted ?? []).length === 1)

  // Still scoped to their own gym — moderation is not a cross-tenant power.
  await admin.from('tenants').delete().eq('slug', 'verify-mod')
  const { data: otherGym } = await admin
    .from('tenants')
    .insert({ name: 'VERIFY Mod Gym', slug: 'verify-mod' })
    .select('id')
    .single()
  const { data: outsideMsg } = await admin
    .from('check_in_messages')
    .insert({ tenant_id: tenantId, check_in_id: mine.id, author_id: cp.id, body: 'scoped' })
    .select('id')
    .single()
  // A staff role in a DIFFERENT tenant must not reach this row. The trainer here is staff
  // of tenantId, so re-check the negative from the client side instead.
  const { data: clientModAttempt } = await client
    .from('check_in_messages')
    .update({ body: 'client edited trainer content' })
    .eq('id', outsideMsg.id)
    .neq('author_id', cp.id)
    .select('id')
  ok('a client still CANNOT moderate', (clientModAttempt ?? []).length === 0)
  await admin.from('tenants').delete().eq('id', otherGym.id)

  // --- clearing missed check-ins (O23, 20261106000003) ----------------------
  // The trainer clears a client's misses from Overdue by stamping dismissed_at; nothing is
  // deleted. A client may not clear (or un-clear) their own: check_ins_update_own lets them
  // update their row, so the client guard pins the column. Fixtures are stamped rows, deleted at
  // the start and in a finally; the trainer's update is the action's own, scoped to them.
  const clearDismissFixtures = async () => {
    await admin.from('check_ins').delete().eq('tenant_id', tenantId).like('title', 'VERIFY Dismiss%')
    await admin.from('check_in_forms').delete().eq('tenant_id', tenantId).eq('name', 'VERIFY Dismiss Form')
    await admin.from('profiles').delete().eq('full_name', 'VERIFY Dismiss Other')
  }
  await clearDismissFixtures()
  try {
    const { data: dForm } = await admin.from('check_in_forms').insert({ tenant_id: tenantId, name: 'VERIFY Dismiss Form' }).select('id').single()
    const { data: dOther } = await admin.from('profiles').insert({ full_name: 'VERIFY Dismiss Other' }).select('id').single()
    const dRow = (clientId, title, dueOn, status) => ({ tenant_id: tenantId, form_id: dForm.id, client_id: clientId, title, due_on: dueOn, status })
    const { data: dRows, error: dErr } = await admin
      .from('check_ins')
      .insert([
        dRow(cp.id, 'VERIFY Dismiss missed 1', daysAgo(9), 'missed'),
        dRow(cp.id, 'VERIFY Dismiss missed 2', daysAgo(8), 'missed'),
        dRow(cp.id, 'VERIFY Dismiss submitted', daysAgo(7), 'submitted'),
        dRow(cp.id, 'VERIFY Dismiss pending', isoIn(new Date(Date.now() + 3 * 86_400_000)), 'pending'),
        dRow(dOther.id, 'VERIFY Dismiss someone else', daysAgo(9), 'missed'),
      ])
      .select('id, title')
    if (dErr) throw dErr
    const dId = (title) => dRows.find((r) => r.title === title).id
    const dismissedAt = async (title) =>
      (await admin.from('check_ins').select('dismissed_at').eq('id', dId(title)).single()).data.dismissed_at

    await client.from('check_ins').update({ dismissed_at: new Date().toISOString() }).eq('id', dId('VERIFY Dismiss missed 1'))
    ok('a client CANNOT clear their own missed check-in', (await dismissedAt('VERIFY Dismiss missed 1')) === null)

    const { data: dCleared, error: dClearErr } = await trainer
      .from('check_ins')
      .update({ dismissed_at: new Date().toISOString() })
      .eq('tenant_id', tenantId)
      .eq('client_id', cp.id)
      .eq('status', 'missed')
      .is('dismissed_at', null)
      .like('title', 'VERIFY Dismiss%')
      .select('id')
    const clearedIds = (dCleared ?? []).map((r) => r.id).sort()
    ok(
      "the trainer clears exactly that client's missed check-ins",
      !dClearErr && JSON.stringify(clearedIds) === JSON.stringify([dId('VERIFY Dismiss missed 1'), dId('VERIFY Dismiss missed 2')].sort()),
    )
    ok(
      '…not one they submitted, not one still due, not anyone else\'s',
      (await dismissedAt('VERIFY Dismiss submitted')) === null &&
        (await dismissedAt('VERIFY Dismiss pending')) === null &&
        (await dismissedAt('VERIFY Dismiss someone else')) === null,
    )
    const { data: kept } = await admin.from('check_ins').select('status').in('id', clearedIds)
    ok('a cleared check-in is kept, still missed — history, not deleted', kept.length === 2 && kept.every((r) => r.status === 'missed'))
    const { data: seen } = await client.from('check_ins').select('dismissed_at').eq('id', dId('VERIFY Dismiss missed 2'))
    ok('the client still sees it in their history, as cleared', (seen ?? []).length === 1 && !!seen[0].dismissed_at)
    await client.from('check_ins').update({ dismissed_at: null }).eq('id', dId('VERIFY Dismiss missed 2'))
    ok('…and cannot un-clear it', (await dismissedAt('VERIFY Dismiss missed 2')) !== null)
  } finally {
    await clearDismissFixtures()
  }

  // --- reminders: the evening of the due day, claimed once -----------------
  // A pending check-in is reminded from 7 PM on its due day, on the studio's clock
  // (20261106000001) — it went out at 3–4 AM until 2026-11-06. When that is depends on the time
  // of day, so the claims here run in two studios made for them, each with a location in a zone
  // where it is now about 8 PM, or about 10 AM, and a client of their own (no login needed: the
  // claim runs as the service role). Vercel Cron can fire a job more than once and the handler can
  // be retried, so the claim has to be atomic too: nothing annoys a client into muting an app
  // faster than the same nag three times in one evening.
  const zoneAt = (localHour) => {
    const k = ((((localHour - new Date().getUTCHours()) % 24) + 24 + 12) % 24) - 12
    return k === 0 ? 'Etc/GMT' : `Etc/GMT${k > 0 ? '-' : '+'}${Math.abs(k)}`
  }
  const dateIn = (tz, offsetDays = 0) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      new Date(Date.now() + offsetDays * 86_400_000),
    )
  const clearReminderFixtures = async () => {
    await admin.from('tenants').delete().like('slug', 'verify-rem-%')
    await admin.from('profiles').delete().eq('full_name', 'VERIFY Reminder Client')
    // Left on the seed client by this section before 2026-11-06, one per run.
    await admin.from('check_ins').delete().eq('tenant_id', tenantId).eq('title', 'VERIFY Reminder')
    await admin.from('check_in_forms').delete().eq('tenant_id', tenantId).eq('name', 'VERIFY Reminder Form')
  }
  await clearReminderFixtures()
  try {
    const EVENING = zoneAt(20)
    const MORNING = zoneAt(10)
    const { data: remGyms, error: remGymErr } = await admin
      .from('tenants')
      .insert([
        { name: 'VERIFY Evening Gym', slug: 'verify-rem-evening', policies: {} },
        { name: 'VERIFY Morning Gym', slug: 'verify-rem-morning', policies: {} },
      ])
      .select('id, slug')
    if (remGymErr) throw remGymErr
    const eveGym = remGyms.find((g) => g.slug === 'verify-rem-evening').id
    const mornGym = remGyms.find((g) => g.slug === 'verify-rem-morning').id
    await admin.from('locations').insert([
      { tenant_id: eveGym, name: 'VERIFY Studio', slug: 'main', timezone: EVENING },
      { tenant_id: mornGym, name: 'VERIFY Studio', slug: 'main', timezone: MORNING },
    ])
    const { data: remClient } = await admin.from('profiles').insert({ full_name: 'VERIFY Reminder Client' }).select('id').single()
    const { data: remForms } = await admin
      .from('check_in_forms')
      .insert([
        { tenant_id: eveGym, name: 'VERIFY Reminder Form' },
        { tenant_id: mornGym, name: 'VERIFY Reminder Form' },
      ])
      .select('id, tenant_id')
    const formIn = (gym) => remForms.find((f) => f.tenant_id === gym).id
    const due = (gym, tz, offsetDays, label) => ({
      tenant_id: gym,
      form_id: formIn(gym),
      client_id: remClient.id,
      title: 'VERIFY Reminder',
      due_on: dateIn(tz, offsetDays),
      status: 'pending',
      _label: label,
    })
    const wanted = [
      due(eveGym, EVENING, 0, 'evening, due today'),
      due(eveGym, EVENING, 1, 'evening, due tomorrow'),
      due(mornGym, MORNING, 0, 'morning, due today'),
      due(mornGym, MORNING, -1, 'morning, due yesterday and still pending'),
    ]
    const { data: remRows, error: remRowsErr } = await admin
      .from('check_ins')
      .insert(wanted.map((w) => ({ tenant_id: w.tenant_id, form_id: w.form_id, client_id: w.client_id, title: w.title, due_on: w.due_on, status: w.status })))
      .select('id, tenant_id, due_on')
    if (remRowsErr) throw remRowsErr
    const idOf = (label) => {
      const w = wanted.find((x) => x._label === label)
      return remRows.find((r) => r.tenant_id === w.tenant_id && r.due_on === w.due_on).id
    }

    const eveClaim = await admin.rpc('claim_due_check_in_reminders', { _tenant: eveGym })
    const mornClaim = await admin.rpc('claim_due_check_in_reminders', { _tenant: mornGym })
    const eveIds = (eveClaim.data ?? []).map((r) => r.check_in_id)
    const mornIds = (mornClaim.data ?? []).map((r) => r.check_in_id)
    ok('at 8 PM on the studio\'s clock, a check-in due today is reminded', !eveClaim.error && eveIds.includes(idOf('evening, due today')))
    ok('…but not one due tomorrow', !eveIds.includes(idOf('evening, due tomorrow')))
    ok('at 10 AM, one due today is NOT reminded yet — it waits for the evening', !mornClaim.error && !mornIds.includes(idOf('morning, due today')))
    ok('an evening already past (due yesterday, still pending) is reminded', mornIds.includes(idOf('morning, due yesterday and still pending')))

    const second = await admin.rpc('claim_due_check_in_reminders', { _tenant: eveGym })
    ok('a second sweep does NOT re-claim it (no double-send)', !(second.data ?? []).map((r) => r.check_in_id).includes(idOf('evening, due today')))
    const { data: stampedReminder } = await admin.from('check_ins').select('reminded_at').eq('id', idOf('evening, due today')).single()
    ok('claiming stamps reminded_at', !!stampedReminder.reminded_at)

    // A submitted check-in is finished business — reminding about it would be nagging someone
    // for work they already did.
    await admin.from('check_ins').update({ status: 'submitted', reminded_at: null }).eq('id', idOf('evening, due today'))
    const third = await admin.rpc('claim_due_check_in_reminders', { _tenant: eveGym })
    ok('a SUBMITTED check-in is never reminded about', !(third.data ?? []).map((r) => r.check_in_id).includes(idOf('evening, due today')))

    // The RPC writes reminded_at, so it must not be reachable from the browser.
    const { error: clientClaimErr } = await client.rpc('claim_due_check_in_reminders', { _tenant: tenantId })
    ok('client CANNOT run the reminder sweep', !!clientClaimErr)
    const { error: trainerClaimErr } = await trainer.rpc('claim_due_check_in_reminders', { _tenant: tenantId })
    ok('even a trainer CANNOT run it (service-role only)', !!trainerClaimErr)
  } finally {
    await clearReminderFixtures()
  }
  const { count: leftover } = await admin.from('check_ins').select('id', { count: 'exact', head: true }).eq('title', 'VERIFY Reminder')
  ok('the reminder fixtures are gone, old runs\' included', leftover === 0)

  // --- progress photos -----------------------------------------------------
  // Paths are <tenant>/<client>/<check-in>/<question>, and the storage policies key off
  // the first two segments. Getting that indexing wrong would expose every client's
  // progress photos to every other client, so it is worth asserting directly.
  const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
  const myPath = `${tenantId}/${cp.id}/${mine.id}/${q1.id}`
  const strangerPath = `${tenantId}/${stranger.id}/${strangerCheckIn.id}/${q1.id}`
  const bucket = (db) => db.storage.from('check-in-photos')

  const up = await bucket(client).upload(myPath, png, { upsert: true, contentType: 'image/png' })
  ok('client uploads a photo to their own path', !up.error)

  const upOther = await bucket(client).upload(strangerPath, png, {
    upsert: true,
    contentType: 'image/png',
  })
  ok("client CANNOT upload to another client's path", !!upOther.error)

  ok('client downloads their own photo', !(await bucket(client).download(myPath)).error)
  ok("trainer CAN download their client's photo", !(await bucket(trainer).download(myPath)).error)

  await bucket(admin).upload(strangerPath, png, { upsert: true, contentType: 'image/png' })
  ok(
    "client CANNOT download another client's photo",
    !!(await bucket(client).download(strangerPath)).error,
  )

  // The bucket is private, so the public route must refuse even a correct path.
  const publicTry = await fetch(`${URL}/storage/v1/object/public/check-in-photos/${myPath}`)
  ok('photo bucket is NOT publicly readable', !publicTry.ok)

  const signed = await bucket(trainer).createSignedUrl(myPath, 60)
  ok('trainer can mint a signed URL for review', !!signed.data?.signedUrl)

  // --- authorisation on the materialisation RPC ----------------------------
  // SECURITY DEFINER + a tenant argument means the function must authorise the caller
  // itself; RLS is bypassed inside the body. A client called this and injected 897 rows
  // into the tenant before the guard was added.
  const { error: clientMatErr } = await client.rpc('materialize_check_ins', {
    _tenant: tenantId,
    _through: '2029-01-01',
  })
  ok('client CANNOT run the materialisation RPC', !!clientMatErr)

  // The horizon is clamped whoever asks, so one call can't generate years of rows.
  const { count: beforeHorizon } = await admin
    .from('check_ins')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
  await trainer.rpc('materialize_check_ins', { _tenant: tenantId, _through: '2032-01-01' })
  const { count: afterHorizon } = await admin
    .from('check_ins')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
  ok('materialisation horizon is clamped (<= ~90 days)', afterHorizon - beforeHorizon <= 95)

  // --- a client cannot rewrite the measurement -----------------------------
  const { data: own } = await admin
    .from('check_ins')
    .select('id, due_on')
    .eq('client_id', cp.id)
    .eq('status', 'pending')
    .limit(1)
    .maybeSingle()
  if (own) {
    const { error: reviewErr } = await client
      .from('check_ins')
      .update({ status: 'reviewed' })
      .eq('id', own.id)
    ok('client CANNOT mark their own check-in reviewed', !!reviewErr)

    await client.from('check_ins').update({ due_on: '2031-01-01' }).eq('id', own.id)
    const { data: afterDue } = await admin
      .from('check_ins')
      .select('due_on')
      .eq('id', own.id)
      .single()
    ok('client CANNOT move their own due date', afterDue.due_on === own.due_on)

    const { data: submittedOk } = await client
      .from('check_ins')
      .update({ status: 'submitted' })
      .eq('id', own.id)
      .select('status')
    ok('client CAN still submit', (submittedOk ?? [])[0]?.status === 'submitted')
  }

  // --- tenant_id on child rows is derived, not trusted ---------------------
  // The write policies authorise via the PARENT row and never constrain tenant_id, so a
  // client could stamp their own answer with another real gym's tenant id — which then
  // satisfies that gym's staff policies. tenant_id is now set from the parent by a trigger.
  await admin.from('tenants').delete().eq('slug', 'verify-victim')
  const { data: victim } = await admin
    .from('tenants')
    .insert({ name: 'VERIFY Victim Gym', slug: 'verify-victim' })
    .select('id')
    .single()

  const { data: stamped } = await client
    .from('check_in_answers')
    .upsert(
      {
        tenant_id: victim.id,
        check_in_id: mine.id,
        question_id: q2.id,
        prompt: 'Bodyweight',
        type: 'number',
        position: 1,
        number_value: 180,
      },
      { onConflict: 'check_in_id,question_id' },
    )
    .select('tenant_id')
  ok(
    'answer tenant_id is derived from its check-in, not the client',
    (stamped ?? [])[0]?.tenant_id === tenantId,
  )

  const { data: stampedMsg } = await client
    .from('check_in_messages')
    .insert({ tenant_id: victim.id, check_in_id: mine.id, author_id: cp.id, body: 'tenant probe' })
    .select('tenant_id')
  ok(
    'message tenant_id is derived from its check-in',
    (stampedMsg ?? [])[0]?.tenant_id === tenantId,
  )

  await admin.from('tenants').delete().eq('id', victim.id)

  // --- a missed check-in cannot be laundered clean -------------------------
  // The first guard allowed any status in (pending, submitted), so a client could walk
  // missed -> pending -> submitted. The sweep only reverts 'pending', so that rewrote the
  // compliance record permanently. Transitions are now whitelisted, not states.
  const { data: missedRow } = await admin
    .from('check_ins')
    .insert({
      tenant_id: tenantId,
      form_id: form.id,
      client_id: cp.id,
      title: 'VERIFY Launder',
      due_on: daysAgo(20),
      status: 'missed',
    })
    .select('id')
    .single()

  await client.from('check_ins').update({ status: 'pending' }).eq('id', missedRow.id)
  const { data: step1 } = await admin
    .from('check_ins')
    .select('status')
    .eq('id', missedRow.id)
    .single()
  ok("client CANNOT reopen a missed check-in", step1.status === 'missed')

  await client.from('check_ins').update({ status: 'submitted' }).eq('id', missedRow.id)
  const { data: step2 } = await admin
    .from('check_ins')
    .select('status')
    .eq('id', missedRow.id)
    .single()
  ok('a missed check-in CANNOT be laundered to submitted', step2.status === 'missed')

  // Staff are not restricted — a trainer reopening one is legitimate.
  const { data: staffReopen } = await trainer
    .from('check_ins')
    .update({ status: 'pending' })
    .eq('id', missedRow.id)
    .select('status')
  ok('trainer CAN reopen a missed check-in', (staffReopen ?? [])[0]?.status === 'pending')

  // --- a message cannot be laundered into another thread -------------------
  const { data: probe } = await client
    .from('check_in_messages')
    .insert({ tenant_id: tenantId, check_in_id: mine.id, author_id: cp.id, body: 'probe' })
    .select('id')
    .single()
  const { data: launder } = await client
    .from('check_in_messages')
    .update({ check_in_id: strangerCheckIn.id })
    .eq('id', probe.id)
    .select('id')
  ok("client CANNOT move their message onto another client's thread", (launder ?? []).length === 0)

  // --- photo edge cases ----------------------------------------------------
  const replace = await bucket(client).upload(myPath, png, {
    upsert: true,
    contentType: 'image/png',
  })
  ok('client CAN retake (overwrite) their own photo', !replace.error)

  const crossTenant = await bucket(client).upload(
    `11111111-1111-1111-1111-111111111111/${cp.id}/x/q1`,
    png,
    { upsert: true, contentType: 'image/png' },
  )
  ok("client CANNOT upload into another tenant's namespace", !!crossTenant.error)

  // --- deleting a form keeps the history -----------------------------------
  const { data: histForm } = await trainer
    .from('check_in_forms')
    .insert({ tenant_id: tenantId, name: 'VERIFY History' })
    .select('id')
    .single()
  const { data: histCheckIn } = await admin
    .from('check_ins')
    .insert({
      tenant_id: tenantId,
      form_id: histForm.id,
      client_id: stranger.id,
      title: 'VERIFY History check-in',
      due_on: daysAgo(30),
      status: 'submitted',
    })
    .select('id')
    .single()
  await admin.from('check_in_answers').insert({
    tenant_id: tenantId,
    check_in_id: histCheckIn.id,
    prompt: 'How was nutrition?',
    type: 'text',
    position: 0,
    text_value: 'kept',
  })
  await trainer.from('check_in_forms').delete().eq('id', histForm.id)
  const { data: survived } = await admin
    .from('check_ins')
    .select('id, form_id')
    .eq('id', histCheckIn.id)
    .maybeSingle()
  const { count: answersLeft } = await admin
    .from('check_in_answers')
    .select('id', { count: 'exact', head: true })
    .eq('check_in_id', histCheckIn.id)
  ok('deleting a form KEEPS submitted check-ins', !!survived && survived.form_id === null)
  ok('deleting a form KEEPS their answers', answersLeft === 1)

  // cleanup — the check-ins first, by title, for the reason given at the top
  await bucket(admin).remove([myPath, strangerPath])
  await clearCheckIns()
  await admin.from('check_in_forms').delete().like('name', 'VERIFY %')
  await admin.from('profiles').delete().eq('id', stranger.id)
  await admin.from('profiles').delete().eq('id', kid)
  const { count: leftCheckIns } = await admin.from('check_ins').select('id', { count: 'exact', head: true }).like('title', 'VERIFY %')
  ok("nothing the suite made is left behind: no VERIFY check-ins on anyone's history", leftCheckIns === 0)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
