// Proves the Phase 2 workout boundary:
//   - only staff build templates; clients can read but not edit them
//   - a client logs sets only against their OWN assignment
//   - a guardian logs on behalf of a dependent
//   - the (assignment_id, client_set_id) key makes a replayed offline write idempotent
//   - no cross-client leakage of logged sets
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

async function run() {
  const client = mk(),
    trainer = mk()
  await client.auth.signInWithPassword({
    email: 'client@untapped.dev',
    password: 'devpassword123',
  })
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

  // Clean slate for repeat runs. Assignments are cleared by title too: template_id is
  // ON DELETE SET NULL (a completed workout is a fact that outlives its template), so
  // dropping the template alone would leave them behind in the trainer's list.
  await admin.from('workout_templates').delete().like('name', 'VERIFY %')
  await admin.from('workout_assignments').delete().like('title', 'VERIFY %')
  await admin.from('profiles').delete().eq('full_name', 'Workout Kid')
  await admin.from('profiles').delete().eq('full_name', 'VERIFY Other')

  // --- templates: staff write, clients read-only ---------------------------
  const { data: tpl, error: tplErr } = await trainer
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: 'VERIFY Upper' })
    .select('id')
    .single()
  ok('trainer creates a workout template', !tplErr && !!tpl)

  const { error: clientTplErr } = await client
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: 'VERIFY Forged' })
  ok('client CANNOT create a template', !!clientTplErr)

  // Changed 2026-08-22. This used to assert the client COULD read any template, on the
  // reasoning that they need the prescription. They do — but only for templates actually
  // assigned to them, and the old `is_tenant_member` policy handed every client the trainer's
  // whole library: other clients' prescriptions, drafts, and programmes he sells. Nothing was
  // assigned yet at this point in the script, so the assertion was pinning the leak in place.
  // See 20260822000003 and verify-gating.mjs; the positive case is re-asserted after the
  // assignment exists, below.
  const { data: clientReadsTpl } = await client
    .from('workout_templates')
    .select('id')
    .eq('id', tpl.id)
  ok('client CANNOT read a template nobody assigned them', (clientReadsTpl ?? []).length === 0)

  // Seed the library if this is a fresh database. The suite must not depend on someone
  // having clicked "seed" in the UI first — it's idempotent, so calling it always is safe.
  await trainer.rpc('seed_exercise_library', { _tenant: tenantId })
  const { data: ex } = await admin
    .from('exercises')
    .select('id')
    .eq('tenant_id', tenantId)
    .limit(1)
    .single()

  const { data: item } = await trainer
    .from('workout_template_items')
    .insert({
      tenant_id: tenantId,
      template_id: tpl.id,
      exercise_id: ex.id,
      position: 0,
      sets: 3,
      reps: '8-10',
    })
    .select('id')
    .single()
  ok('trainer adds an exercise to the template', !!item)

  // --- assignment ----------------------------------------------------------
  const { data: assignment, error: asgErr } = await trainer
    .from('workout_assignments')
    .insert({
      tenant_id: tenantId,
      client_id: cp.id,
      template_id: tpl.id,
      title: 'VERIFY Upper',
      scheduled_on: '2026-07-19',
    })
    .select('id')
    .single()
  ok('trainer assigns the workout to a client', !asgErr && !!assignment)

  // The positive half of the pair above: assignment is what unlocks the prescription.
  const { data: tplAfterAssign } = await client
    .from('workout_templates')
    .select('id')
    .eq('id', tpl.id)
  ok('...and NOW the client can read that template', (tplAfterAssign ?? []).length === 1)
  const { data: itemsAfterAssign } = await client
    .from('workout_template_items')
    .select('id')
    .eq('template_id', tpl.id)
  ok('...and its prescribed items', (itemsAfterAssign ?? []).length === 1)

  const { error: clientAsgErr } = await client.from('workout_assignments').insert({
    tenant_id: tenantId,
    client_id: cp.id,
    title: 'VERIFY Self-assigned',
  })
  ok('client CANNOT assign themselves a workout', !!clientAsgErr)

  // --- logging -------------------------------------------------------------
  const setRow = (n, reps) => ({
    tenant_id: tenantId,
    assignment_id: assignment.id,
    exercise_id: ex.id,
    client_set_id: `${item.id}:${n}`,
    set_number: n,
    reps,
    weight_kg: 60,
    completed: true,
  })

  const { error: logErr } = await client
    .from('logged_sets')
    .upsert(setRow(1, 10), { onConflict: 'assignment_id,client_set_id' })
  ok('client logs a set against their own assignment', !logErr)

  // The offline outbox replays the same payload; it must land exactly once.
  await client.from('logged_sets').upsert(setRow(1, 10), { onConflict: 'assignment_id,client_set_id' })
  await client.from('logged_sets').upsert(setRow(1, 10), { onConflict: 'assignment_id,client_set_id' })
  const { data: afterReplay } = await admin
    .from('logged_sets')
    .select('id')
    .eq('assignment_id', assignment.id)
  ok('replaying the same offline write is idempotent', (afterReplay ?? []).length === 1)

  // A correction to the same set overwrites rather than duplicating.
  await client.from('logged_sets').upsert(setRow(1, 12), { onConflict: 'assignment_id,client_set_id' })
  const { data: corrected } = await admin
    .from('logged_sets')
    .select('id, reps')
    .eq('assignment_id', assignment.id)
  ok(
    'correcting a set overwrites in place',
    (corrected ?? []).length === 1 && corrected[0].reps === 12,
  )

  // --- set types ------------------------------------------------------------
  // The whole point of the feature: a warm-up is stored, but every metric built on
  // logged_sets must ignore it. If this ever regresses, a 45lb ramp-up set starts counting
  // as training volume again.
  const { data: defaulted } = await admin
    .from('logged_sets')
    .select('set_type')
    .eq('assignment_id', assignment.id)
    .limit(1)
    .maybeSingle()
  ok("a set logged without a type defaults to 'working'", defaulted?.set_type === 'working')

  const warmup = { ...setRow(2, 15), client_set_id: `${item.id}:2`, weight_kg: 20, set_type: 'warmup' }
  const { error: warmErr } = await client
    .from('logged_sets')
    .upsert(warmup, { onConflict: 'assignment_id,client_set_id' })
  ok('client logs a warm-up set', !warmErr)

  const { data: allSets } = await admin
    .from('logged_sets')
    .select('set_type')
    .eq('assignment_id', assignment.id)
  const { data: workingOnly } = await admin
    .from('logged_sets')
    .select('set_type')
    .eq('assignment_id', assignment.id)
    .eq('set_type', 'working')
  ok(
    'the warm-up is stored but excluded by the working-set filter the stats use',
    (allSets ?? []).length === 2 && (workingOnly ?? []).length === 1,
  )

  const { error: badTypeErr } = await client
    .from('logged_sets')
    .upsert(
      { ...setRow(3, 5), client_set_id: `${item.id}:3`, set_type: 'not_a_real_type' },
      { onConflict: 'assignment_id,client_set_id' },
    )
  ok('an unknown set type is rejected by the enum', !!badTypeErr)

  // RPE has a column since Phase 2 but was never written until now.
  await client
    .from('logged_sets')
    .upsert({ ...setRow(1, 12), rpe: 8.5 }, { onConflict: 'assignment_id,client_set_id' })
  const { data: withRpe } = await admin
    .from('logged_sets')
    .select('rpe')
    .eq('client_set_id', `${item.id}:1`)
    .maybeSingle()
  ok('client records an RPE', Number(withRpe?.rpe) === 8.5)

  const { data: trainerSees } = await trainer
    .from('logged_sets')
    .select('id')
    .eq('assignment_id', assignment.id)
  // Counts the working set AND the warm-up: the trainer sees the whole log, including the
  // sets the metrics exclude. Asserted as "everything the admin can see" rather than a fixed
  // number, so adding a set above doesn't silently turn this into a different test.
  const { data: adminSees } = await admin
    .from('logged_sets')
    .select('id')
    .eq('assignment_id', assignment.id)
  ok(
    "trainer CAN read their client's whole log",
    (trainerSees ?? []).length === (adminSees ?? []).length && (trainerSees ?? []).length > 1,
  )

  // tenant_id is derived from the parent assignment, not taken from the request. The write
  // policy authorises via the assignment and never constrains this column, so without the
  // trigger a client could stamp their set with another real gym's id — which then
  // satisfies that gym's staff policies.
  await admin.from('tenants').delete().eq('slug', 'verify-victim-w')
  const { data: victim } = await admin
    .from('tenants')
    .insert({ name: 'VERIFY Victim W', slug: 'verify-victim-w' })
    .select('id')
    .single()
  const { data: stamped } = await client
    .from('logged_sets')
    .upsert(
      { ...setRow(2, 8), tenant_id: victim.id },
      { onConflict: 'assignment_id,client_set_id' },
    )
    .select('tenant_id')
  ok(
    'logged set tenant_id is derived from its assignment, not the client',
    (stamped ?? [])[0]?.tenant_id === tenantId,
  )
  await admin.from('tenants').delete().eq('id', victim.id)

  // --- another client's workout is untouchable -----------------------------
  const { data: otherProfile, error: otherProfileErr } = await admin
    .from('profiles')
    .insert({ full_name: 'VERIFY Other' })
    .select('id')
    .single()
  if (otherProfileErr) throw otherProfileErr
  const { data: otherAsg } = await admin
    .from('workout_assignments')
    .insert({
      tenant_id: tenantId,
      client_id: otherProfile.id,
      template_id: tpl.id,
      title: 'VERIFY Other Workout',
    })
    .select('id')
    .single()

  const { data: otherVisible } = await client
    .from('workout_assignments')
    .select('id')
    .eq('id', otherAsg.id)
  ok("client CANNOT see another client's assignment", (otherVisible ?? []).length === 0)

  const { error: otherLogErr } = await client.from('logged_sets').insert({
    tenant_id: tenantId,
    assignment_id: otherAsg.id,
    exercise_id: ex.id,
    client_set_id: 'forged:1',
    set_number: 1,
    reps: 1,
  })
  ok("client CANNOT log against another client's assignment", !!otherLogErr)

  // --- guardian logs for a dependent ---------------------------------------
  const { data: kid } = await client.rpc('add_dependent', {
    _tenant: tenantId,
    _full_name: 'Workout Kid',
  })
  const { data: kidAsg } = await trainer
    .from('workout_assignments')
    .insert({
      tenant_id: tenantId,
      client_id: kid,
      template_id: tpl.id,
      title: 'VERIFY Kid Workout',
    })
    .select('id')
    .single()

  const { error: kidLogErr } = await client.from('logged_sets').insert({
    tenant_id: tenantId,
    assignment_id: kidAsg.id,
    exercise_id: ex.id,
    client_set_id: 'kid:1',
    set_number: 1,
    reps: 8,
  })
  ok('guardian CAN log on behalf of their dependent', !kidLogErr)

  // --- completion ----------------------------------------------------------
  const { data: finished } = await client
    .from('workout_assignments')
    .update({ status: 'completed', client_note: 'felt good' })
    .eq('id', assignment.id)
    .select('id, status')
  ok('client CAN mark their own workout complete', (finished ?? [])[0]?.status === 'completed')

  const { data: forgedFinish } = await client
    .from('workout_assignments')
    .update({ status: 'completed' })
    .eq('id', otherAsg.id)
    .select('id')
  ok("client CANNOT complete another client's workout", (forgedFinish ?? []).length === 0)

  // cleanup — assignments first, so nothing survives the template deletion.
  await admin.from('workout_assignments').delete().like('title', 'VERIFY %')
  await admin.from('workout_templates').delete().eq('id', tpl.id)
  await admin.from('profiles').delete().eq('id', otherProfile.id)
  await admin.from('profiles').delete().eq('id', kid)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
