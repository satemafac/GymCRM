// Programmes as weeks × days, put on a client from a start date (O4, O6) — the database half.
//
// The properties that carry the weight:
//   * copies at both steps — a programme day is its own copy of a library workout, and a
//     client's calendar gets its own copy of every day — so neither the library nor the
//     programme can reach into a client's workouts after the fact;
//   * the dates — day d of week w lands on start + (w-1)*7 + (d-1);
//   * the in-person rule holds for a programme a trainer assigns, and only a real purchase of
//     this programme by this client can mark workouts as bought;
//   * stopping a programme removes what was not started and keeps what was.
//
// Assertions run as the role the app runs as; the service role sets up fixtures, reads ground
// truth, and stands in for the Stripe webhook where the code will run as it. Safe to run twice.
import { createClient } from '@supabase/supabase-js'

const BASE = 'http://127.0.0.1:54321'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const admin = createClient(BASE, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
const mk = () => createClient(BASE, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0,
  fail = 0
const ok = (l, c) => {
  if (c) pass++
  else fail++
  console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`)
}

const FIELDS = 'exercise_id, position, group_label, sets, reps, weight, rest_seconds, notes'
const itemsOf = async (templateId) =>
  (
    await admin.from('workout_template_items').select(FIELDS).eq('template_id', templateId).order('position')
  ).data ?? []
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

async function run() {
  const trainer = mk(),
    client = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
  const { data: cAuth } = await client.auth.signInWithPassword({
    email: 'client@untapped.dev',
    password: 'devpassword123',
  })
  const clientId = cAuth.user.id
  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const stamp = Date.now()
  const { data: prof } = await admin.from('profiles').select('client_type').eq('id', clientId).single()
  await admin.from('profiles').update({ client_type: 'virtual' }).eq('id', clientId)

  const made = { programs: [], templates: [], exercises: [], tenants: [], purchases: [] }

  // ---- fixtures: a library workout with two rows ------------------------------
  const ex = async (tid, name) => {
    const id = (await admin.from('exercises').insert({ tenant_id: tid, name, category: 'Upper Body' }).select('id').single()).data.id
    made.exercises.push(id)
    return id
  }
  const press = await ex(tenantId, `Prog Press ${stamp}`)
  const row = await ex(tenantId, `Prog Row ${stamp}`)
  const { data: lib } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: `Push Day ${stamp}`, notes: 'Warm up first' })
    .select('id')
    .single()
  made.templates.push(lib.id)
  await admin.from('workout_template_items').insert([
    { tenant_id: tenantId, template_id: lib.id, exercise_id: press, position: 0, sets: 4, reps: '8', weight: '135 lb', rest_seconds: 90 },
    { tenant_id: tenantId, template_id: lib.id, exercise_id: row, position: 1, sets: 3, reps: '10', rest_seconds: 60 },
  ])
  const libItems = await itemsOf(lib.id)

  // ---- a programme that is not for sale ---------------------------------------
  const { data: prog, error: progErr } = await trainer
    .from('programs')
    .insert({ tenant_id: tenantId, title: `12-Week Beginner ${stamp}`, kind: 'calendar', weeks: 2 })
    .select('id, price_cents, slug, is_published')
    .single()
  ok('a trainer creates a programme with no price and no address', !progErr && prog?.price_cents === null && prog?.slug === null)
  made.programs.push(prog.id)
  const publish = await trainer.from('programs').update({ is_published: true }).eq('id', prog.id).select('id')
  ok('it cannot be published without a price and an address', !!publish.error)

  // ---- building it --------------------------------------------------------------
  const add = (args, as = trainer) => as.rpc('program_add_workout', { _program: prog.id, ...args })
  const d1 = await add({ _week: 1, _day: 1, _source: lib.id })
  ok('a library workout goes onto week 1, day 1', !d1.error && !!d1.data)
  const { data: d1Row } = await admin.from('program_workouts').select('template_id, position').eq('id', d1.data).single()
  const { data: d1Tpl } = await admin.from('workout_templates').select('name, notes, scope, program_id').eq('id', d1Row.template_id).single()
  ok('as the programme’s own copy, not the library workout', d1Row.template_id !== lib.id && d1Tpl.scope === 'program' && d1Tpl.program_id === prog.id)
  ok('keeping its name (no "(copy)") and its note', d1Tpl.name === `Push Day ${stamp}` && d1Tpl.notes === 'Warm up first')
  ok('and every row of its prescription', same(await itemsOf(d1Row.template_id), libItems))

  await trainer.from('workout_template_items').update({ sets: 5 }).eq('template_id', d1Row.template_id).eq('position', 0)
  ok('editing the programme’s copy leaves the library workout alone', (await itemsOf(lib.id))[0].sets === 4)

  const d1b = await add({ _week: 1, _day: 1, _name: `Finisher ${stamp}` })
  const { data: d1bRow } = await admin.from('program_workouts').select('position, template_id').eq('id', d1b.data).single()
  ok('a second workout on the same day goes after the first', d1bRow?.position === 1)
  const d3 = await add({ _week: 1, _day: 3, _name: `Legs ${stamp}` })
  ok('a blank workout can be put on a day', !d3.error)

  ok('week 3 of a 2-week programme is refused', !!(await add({ _week: 3, _day: 1, _source: lib.id })).error)
  ok('day 8 is refused', !!(await add({ _week: 1, _day: 8, _source: lib.id })).error)
  ok('a client cannot build a programme', !!(await add({ _week: 1, _day: 2, _source: lib.id }, client)).error)

  // The schedule only ever holds the programme's own copies.
  const direct = await trainer
    .from('program_workouts')
    .insert({ tenant_id: tenantId, program_id: prog.id, week: 1, day: 2, template_id: lib.id })
    .select('id')
  ok('a library workout cannot be put on a day without being copied', !!direct.error)
  const loose = await trainer.from('workout_templates').update({ scope: 'program' }).eq('id', lib.id).select('id')
  ok('a workout cannot claim to be a programme’s without naming the programme', !!loose.error)

  const { data: libraryList } = await trainer
    .from('workout_templates')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('scope', 'library')
    .ilike('name', `%${stamp}%`)
  ok('the library list shows only the library workout, not the programme’s copies', (libraryList ?? []).length === 1)

  // ---- weeks -------------------------------------------------------------------------
  const rep = await trainer.rpc('program_add_week', { _program: prog.id, _after: 1, _copy: true })
  ok('week 1 can be repeated as the next week', rep.data === 2)
  const { data: progAfter } = await admin.from('programs').select('weeks').eq('id', prog.id).single()
  ok('the programme grows a week', progAfter.weeks === 3)
  const { data: sched } = await admin
    .from('program_workouts')
    .select('week, day, position, template_id, workout_templates(name)')
    .eq('program_id', prog.id)
    .order('week')
    .order('day')
    .order('position')
  const wk = (w) => (sched ?? []).filter((s) => s.week === w)
  ok(
    'the repeated week has the same workouts on the same days',
    same(wk(2).map((s) => [s.day, s.position, s.workout_templates.name]), wk(1).map((s) => [s.day, s.position, s.workout_templates.name])),
  )
  ok('as new copies of their own', wk(2).every((s) => !wk(1).some((o) => o.template_id === s.template_id)))
  ok('the old (empty) week 2 moved down to 3', wk(3).length === 0)

  const rm = await trainer.rpc('program_remove_week', { _program: prog.id, _week: 3 })
  ok('an empty week can be removed', rm.data === 2)

  // A throwaway programme to remove a week that has workouts in it.
  const { data: tmp } = await trainer
    .from('programs')
    .insert({ tenant_id: tenantId, title: `Throwaway ${stamp}`, kind: 'calendar', weeks: 2 })
    .select('id')
    .single()
  made.programs.push(tmp.id)
  await trainer.rpc('program_add_workout', { _program: tmp.id, _week: 1, _day: 1, _source: lib.id })
  const w2 = await trainer.rpc('program_add_workout', { _program: tmp.id, _week: 2, _day: 2, _source: lib.id })
  const { data: w2Row } = await admin.from('program_workouts').select('template_id').eq('id', w2.data).single()
  await trainer.rpc('program_remove_week', { _program: tmp.id, _week: 1 })
  const { data: tmpSched } = await admin.from('program_workouts').select('week, day, template_id').eq('program_id', tmp.id)
  ok('removing week 1 takes its workouts with it and moves week 2 up', (tmpSched ?? []).length === 1 && tmpSched[0].week === 1 && tmpSched[0].template_id === w2Row.template_id)
  ok('a programme cannot lose its last week', !!(await trainer.rpc('program_remove_week', { _program: tmp.id, _week: 1 })).error)

  // ---- putting a client on it --------------------------------------------------------
  const START = '2099-03-02' // a Monday
  const enrol = await trainer.rpc('assign_program', { _program: prog.id, _client: clientId, _start: START })
  ok('a trainer puts a client on the programme from a start date', !enrol.error && !!enrol.data)
  const { data: asg } = await admin
    .from('workout_assignments')
    .select('id, title, scheduled_on, template_id, program_id, status')
    .eq('client_program_id', enrol.data)
    .order('scheduled_on')
    .order('title')
  ok('every day of every week becomes a workout in their calendar (6)', (asg ?? []).length === 6)
  const dates = (asg ?? []).map((a) => a.scheduled_on)
  ok(
    'on the right dates: day 1 → Mon 2 Mar, day 3 → Wed 4 Mar, week 2 → a week later',
    same([...new Set(dates)], ['2099-03-02', '2099-03-04', '2099-03-09', '2099-03-11']),
  )
  const progTemplates = (sched ?? []).filter((s) => s.week <= 2).map((s) => s.template_id)
  ok('each workout is the client’s own copy, not the programme’s', (asg ?? []).every((a) => !progTemplates.includes(a.template_id)))
  ok('one copy per workout', new Set((asg ?? []).map((a) => a.template_id)).size === 6)
  const { data: copyScopes } = await admin.from('workout_templates').select('scope').in('id', (asg ?? []).map((a) => a.template_id))
  ok('scoped to the client, so the library never lists them', (copyScopes ?? []).every((c) => c.scope === 'client'))
  const pushAsg = (asg ?? []).find((a) => a.title === `Push Day ${stamp}`)
  ok('carrying the programme’s prescription as it stood (5 sets, the edit)', (await itemsOf(pushAsg.template_id))[0]?.sets === 5)
  ok('not marked as bought — a trainer assigned it', (asg ?? []).every((a) => a.program_id === null))

  // The client's view.
  const { data: theirs } = await client.from('workout_assignments').select('id').eq('client_program_id', enrol.data)
  ok('the client sees all six', (theirs ?? []).length === 6)
  const { data: theirItems } = await client.from('workout_template_items').select('id').eq('template_id', pushAsg.template_id)
  ok('and the exercises in them', (theirItems ?? []).length === 2)
  const { data: theirEnrol } = await client.from('client_programs').select('title, weeks, start_on').eq('id', enrol.data).single()
  ok('and which programme it is, and when it started', theirEnrol?.title === `12-Week Beginner ${stamp}` && theirEnrol?.weeks === 2 && theirEnrol?.start_on === START)
  const { data: master } = await client.from('program_workouts').select('id').eq('program_id', prog.id)
  ok('but never the master programme', (master ?? []).length === 0)

  // Copies all the way down: changing the programme now leaves the client's calendar alone.
  await trainer.from('workout_template_items').update({ sets: 9 }).eq('template_id', d1Row.template_id).eq('position', 0)
  await trainer.from('workout_templates').update({ name: `Renamed ${stamp}` }).eq('id', d1Row.template_id)
  ok('editing the programme after assigning leaves the client’s sets alone', (await itemsOf(pushAsg.template_id))[0]?.sets === 5)
  const { data: pushAfter } = await admin.from('workout_assignments').select('title').eq('id', pushAsg.id).single()
  ok('and their workout’s name', pushAfter.title === `Push Day ${stamp}`)

  // The other direction: the trainer adjusts this one client's copy ("Adjust for …").
  await trainer.from('workout_template_items').update({ reps: '6' }).eq('template_id', pushAsg.template_id).eq('position', 0)
  ok(
    'adjusting one client’s workout changes theirs and not the program’s',
    (await itemsOf(pushAsg.template_id))[0]?.reps === '6' && (await itemsOf(d1Row.template_id))[0]?.reps === '8',
  )

  // ---- who may assign ---------------------------------------------------------------------
  const countEnrolments = async () =>
    (await admin.from('client_programs').select('id', { count: 'exact', head: true }).eq('client_id', clientId)).count
  const beforeGate = await countEnrolments()
  await admin.from('profiles').update({ client_type: 'in_person' }).eq('id', clientId)
  const inPerson = await trainer.rpc('assign_program', { _program: prog.id, _client: clientId, _start: START })
  ok('an in-person client cannot be put on a programme (his rule)', !!inPerson.error)
  ok('and the refusal leaves nothing half-made', (await countEnrolments()) === beforeGate)
  await admin.from('profiles').update({ client_type: 'virtual' }).eq('id', clientId)

  ok('a client cannot put themselves on a programme', !!(await client.rpc('assign_program', { _program: prog.id, _client: clientId, _start: START })).error)

  const { data: rival } = await admin.from('tenants').insert({ name: `Rival ${stamp}`, slug: `rival-prog-${stamp}` }).select('id').single()
  made.tenants.push(rival.id)
  const { data: rivalProg } = await admin.from('programs').insert({ tenant_id: rival.id, title: 'Rival plan', kind: 'calendar' }).select('id').single()
  ok('a trainer cannot use another workspace’s programme', !!(await trainer.rpc('assign_program', { _program: rivalProg.id, _client: clientId, _start: START })).error)

  // ---- bought, not assigned (provisioning will run this as the service role) ----------
  // A made-up id fails on the foreign key whatever the function does, so the case that tests
  // the check is a REAL purchase — of a different programme — passed off as this one.
  const { data: otherPurchase } = await admin
    .from('program_purchases')
    .insert({ tenant_id: tenantId, program_id: tmp.id, client_id: clientId, buyer_email: 'client@untapped.dev', amount_cents: 1900, stripe_session_id: `cs_test_other_${stamp}` })
    .select('id')
    .single()
  made.purchases.push(otherPurchase.id)
  await admin.from('profiles').update({ client_type: 'in_person' }).eq('id', clientId)
  const wrongProgramme = await trainer.rpc('assign_program', { _program: prog.id, _client: clientId, _start: START, _purchase: otherPurchase.id })
  ok('a genuine purchase of a different programme cannot unlock this one for an in-person client', !!wrongProgramme.error)
  await admin.from('profiles').update({ client_type: 'virtual' }).eq('id', clientId)
  const { data: purchase } = await admin
    .from('program_purchases')
    .insert({ tenant_id: tenantId, program_id: prog.id, client_id: clientId, buyer_email: 'client@untapped.dev', amount_cents: 2900, stripe_session_id: `cs_test_${stamp}` })
    .select('id')
    .single()
  made.purchases.push(purchase.id)
  await admin.from('profiles').update({ client_type: 'in_person' }).eq('id', clientId)
  const bought = await admin.rpc('assign_program', { _program: prog.id, _client: clientId, _start: '2099-06-01', _purchase: purchase.id })
  ok('a real purchase provisions the programme, even for an in-person client', !bought.error && !!bought.data)
  const { data: boughtAsg } = await client.from('workout_assignments').select('program_id').eq('client_program_id', bought.data)
  ok('marked as bought, so the in-person buyer can see what they paid for', (boughtAsg ?? []).length === 6 && boughtAsg.every((a) => a.program_id === prog.id))
  await admin.from('profiles').update({ client_type: 'virtual' }).eq('id', clientId)

  // ---- stopping early ----------------------------------------------------------------------
  const [first, second] = asg
  await admin.from('workout_assignments').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', first.id)
  await admin.from('workout_assignments').update({ status: 'in_progress' }).eq('id', second.id)
  const notStarted = asg.slice(2)

  const byClient = await client.rpc('end_client_program', { _enrolment: enrol.data })
  const { data: stillOn } = await admin.from('client_programs').select('ended_at').eq('id', enrol.data).single()
  ok('a client cannot take themselves off a programme', (byClient.error || byClient.data === 0) && stillOn.ended_at === null)

  const ended = await trainer.rpc('end_client_program', { _enrolment: enrol.data })
  ok('stopping removes the four not yet started', ended.data === 4)
  const { data: left } = await admin.from('workout_assignments').select('id, status').eq('client_program_id', enrol.data)
  ok('and keeps the finished one and the one in progress', (left ?? []).length === 2)
  const { data: goneCopies } = await admin.from('workout_templates').select('id').in('id', notStarted.map((a) => a.template_id))
  ok('their copies go with them', (goneCopies ?? []).length === 0)
  const { data: endedRow } = await admin.from('client_programs').select('ended_at').eq('id', enrol.data).single()
  ok('the programme is marked stopped', !!endedRow.ended_at)
  ok('stopping it again changes nothing', (await trainer.rpc('end_client_program', { _enrolment: enrol.data })).data === 0)

  // ---- deleting the programme ---------------------------------------------------------------
  await admin.from('program_purchases').delete().eq('id', purchase.id) // sold programmes cannot be deleted; this one is a fixture
  made.purchases = made.purchases.filter((id) => id !== purchase.id)
  const del = await trainer.from('programs').delete().eq('id', prog.id).select('id')
  ok('a programme no one has bought can be deleted', (del.data ?? []).length === 1)
  const { data: enrolAfter } = await admin.from('client_programs').select('program_id, title').eq('id', enrol.data).single()
  ok('the client keeps their record of it, title and all', enrolAfter.program_id === null && enrolAfter.title === `12-Week Beginner ${stamp}`)
  const { data: keptCopy } = await admin.from('workout_templates').select('id').eq('id', first.template_id)
  ok('and the workouts in their calendar', (keptCopy ?? []).length === 1)
  const { data: progCopies } = await admin.from('workout_templates').select('id').eq('program_id', prog.id)
  ok('while the programme’s own copies go with it', (progCopies ?? []).length === 0)
  made.programs = made.programs.filter((id) => id !== prog.id)

  // ---- cleanup -----------------------------------------------------------------------------
  // By stamp as well as by id: when a rule is broken on purpose (to prove this suite can fail),
  // rows that should not exist do, and are in no list (the tasks suite learned this first).
  const enrolIds = [enrol.data, bought.data].filter(Boolean)
  await admin.from('workout_assignments').delete().in('client_program_id', enrolIds)
  await admin.from('workout_assignments').delete().ilike('title', `%${stamp}%`)
  await admin.from('client_programs').delete().in('id', enrolIds)
  await admin.from('client_programs').delete().ilike('title', `%${stamp}%`)
  if (made.purchases.length) await admin.from('program_purchases').delete().in('id', made.purchases)
  await admin.from('programs').delete().in('id', made.programs)
  await admin.from('programs').delete().ilike('title', `%${stamp}%`)
  await admin.from('workout_template_items').delete().in('template_id', made.templates)
  await admin.from('workout_templates').delete().in('id', made.templates)
  await admin.from('workout_templates').delete().ilike('name', `%${stamp}%`)
  await admin.from('exercises').delete().in('id', made.exercises)
  await admin.from('programs').delete().in('tenant_id', made.tenants)
  await admin.from('tenants').delete().in('id', made.tenants)
  await admin.from('profiles').update({ client_type: prof.client_type }).eq('id', clientId)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
