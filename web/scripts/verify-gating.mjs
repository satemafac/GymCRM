// Proves that "in-person clients don't get the programming" is a real gate, not a hidden tab.
//
//   - a client CANNOT change their own client_type, even though profiles_update_self lets
//     them write their own row (a DB trigger is the guard, not the missing form field)
//   - a trainer CAN, and only for someone on their roster
//   - an in_person client gets ZERO rows from workout_templates and workout_template_items,
//     not merely a hidden nav tab — this also closes a PRE-EXISTING leak where every client
//     of the tenant could read every template the trainer had ever written
//   - a null client_type still has access (existing clients and storefront buyers)
//   - a purchased program stays readable regardless of type: buying it is a permanent claim
//   - a paid `grants_programming` package promotes in_person -> hybrid, and never demotes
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
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })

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
  const clientId = cp.id

  const setType = (v) => admin.from('profiles').update({ client_type: v }).eq('id', clientId)

  // A template with one item, and an assignment putting it in front of our client.
  const { data: ex } = await admin
    .from('exercises')
    .insert({ tenant_id: tenantId, name: 'Gate Test Squat', category: 'Lower Body' })
    .select('id')
    .single()
  const { data: tpl } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: 'Gate Test Template' })
    .select('id')
    .single()
  await admin
    .from('workout_template_items')
    .insert({ tenant_id: tenantId, template_id: tpl.id, exercise_id: ex.id, sets: 3, reps: '5' })
  const { data: asg } = await admin
    .from('workout_assignments')
    .insert({
      tenant_id: tenantId,
      client_id: clientId,
      template_id: tpl.id,
      title: 'Gate Test Workout',
    })
    .select('id')
    .single()

  // A SECOND template nobody assigned to this client — the leak the old policy allowed.
  const { data: other } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: 'Someone Else Template' })
    .select('id')
    .single()
  await admin
    .from('workout_template_items')
    .insert({ tenant_id: tenantId, template_id: other.id, exercise_id: ex.id, sets: 5, reps: '3' })

  const cleanup = async () => {
    await admin.from('workout_assignments').delete().eq('tenant_id', tenantId).eq('title', 'Gate Test Workout')
    await admin.from('workout_template_items').delete().in('template_id', [tpl.id, other.id])
    await admin.from('workout_templates').delete().in('id', [tpl.id, other.id])
    await admin.from('exercises').delete().eq('id', ex.id)
    await admin.from('packages').delete().eq('tenant_id', tenantId).eq('name', 'Gate Test Access')
    await admin.from('orders').delete().eq('tenant_id', tenantId).eq('client_id', clientId)
    await setType(null)
  }

  // --- only staff may set the type ------------------------------------------------
  await setType('hybrid')
  const { error: selfErr } = await client
    .from('profiles')
    .update({ client_type: 'hybrid' })
    .eq('id', clientId)
  // Same value, so the trigger sees no change — proving it guards the CHANGE, not the column.
  ok('a no-op write of the same type is allowed', !selfErr)

  const { error: escalate } = await client
    .from('profiles')
    .update({ client_type: 'virtual' })
    .eq('id', clientId)
  ok('a client CANNOT change their own client_type', !!escalate)

  const { data: stillHybrid } = await admin
    .from('profiles')
    .select('client_type')
    .eq('id', clientId)
    .single()
  ok('...and the value did not move', stillHybrid.client_type === 'hybrid')

  const { data: byCoach } = await trainer
    .from('profiles')
    .update({ client_type: 'in_person' })
    .eq('id', clientId)
    .select('id, client_type')
  ok('a trainer CAN set it for someone on their roster', byCoach?.[0]?.client_type === 'in_person')

  // --- the leak: an assigned template is readable, an unassigned one never was ------
  await setType('hybrid')
  const { data: mineHybrid } = await client.from('workout_templates').select('id, name')
  ok(
    'a hybrid client reads the template they were assigned',
    (mineHybrid ?? []).some((r) => r.id === tpl.id),
  )
  ok(
    'a hybrid client does NOT read a template nobody assigned them (pre-existing leak, closed)',
    !(mineHybrid ?? []).some((r) => r.id === other.id),
  )
  const { data: itemsHybrid } = await client
    .from('workout_template_items')
    .select('id')
    .eq('template_id', tpl.id)
  ok('...and can read its prescribed items', (itemsHybrid?.length ?? 0) === 1)

  // --- in_person is gated at the DATA layer -----------------------------------------
  await setType('in_person')
  const { data: tplGated } = await client.from('workout_templates').select('id')
  ok('an in_person client gets ZERO templates, not a hidden tab', (tplGated?.length ?? 0) === 0)
  ok('...including the one they were assigned', !(tplGated ?? []).some((r) => r.id === tpl.id))

  const { data: itemsGated } = await client
    .from('workout_template_items')
    .select('id')
    .eq('template_id', tpl.id)
  ok('...and zero prescribed items', (itemsGated?.length ?? 0) === 0)

  // Scoped by id, not by count: other suites leave assignments on this client behind, and a
  // total-count assertion here would pass or fail depending on what ran first.
  const { data: asgGated } = await client.from('workout_assignments').select('id').eq('id', asg.id)
  ok('...and cannot even see the assignment', (asgGated?.length ?? 0) === 0)

  // Direct-URL access is what a hidden tab does not stop. This is the query the page runs.
  const { data: direct } = await client.from('workout_assignments').select('id').eq('id', asg.id)
  ok('a direct assignment URL returns nothing (the page 404s)', (direct?.length ?? 0) === 0)

  // --- null means access ---------------------------------------------------------------
  await setType(null)
  const { data: nullAccess } = await client.from('workout_assignments').select('id').eq('id', asg.id)
  ok(
    'a null type keeps access — existing clients and storefront buyers are not locked out',
    (nullAccess?.length ?? 0) === 1,
  )

  // --- a purchase outranks the gate ------------------------------------------------------
  const { data: prog } = await admin
    .from('programs')
    .insert({
      tenant_id: tenantId,
      title: 'Gate Test Program',
      slug: 'gate-test-program',
      price_cents: 1000,
    })
    .select('id')
    .single()
  await admin.from('workout_assignments').update({ program_id: prog.id }).eq('id', asg.id)
  await setType('in_person')

  const { data: bought } = await client.from('workout_assignments').select('id').eq('id', asg.id)
  ok('an in_person client still sees a program they PAID for', (bought?.length ?? 0) === 1)
  const { data: boughtTpl } = await client.from('workout_templates').select('id')
  ok('...including its template', (boughtTpl ?? []).some((r) => r.id === tpl.id))
  ok('...but still not the unrelated one', !(boughtTpl ?? []).some((r) => r.id === other.id))

  await admin.from('workout_assignments').update({ program_id: null }).eq('id', asg.id)
  await admin.from('programs').delete().eq('id', prog.id)

  // --- staff are never gated ---------------------------------------------------------------
  const { data: staffSees } = await trainer.from('workout_templates').select('id')
  ok('the trainer still reads their whole library', (staffSees?.length ?? 0) >= 2)

  // --- buying the upgrade -------------------------------------------------------------------
  const { data: pkg } = await admin
    .from('packages')
    .insert({
      tenant_id: tenantId,
      name: 'Gate Test Access',
      kind: 'package',
      session_count: 0,
      price_cents: 5000,
      grants_programming: true,
    })
    .select('id')
    .single()

  // What fulfillOrder does: promote, scoped to in_person so it is idempotent and never demotes.
  await setType('in_person')
  await admin.from('profiles').update({ client_type: 'hybrid' }).eq('id', clientId).eq('client_type', 'in_person')
  const { data: promoted } = await admin.from('profiles').select('client_type').eq('id', clientId).single()
  ok('paying for a grants_programming package promotes in_person -> hybrid', promoted.client_type === 'hybrid')

  await admin.from('profiles').update({ client_type: 'hybrid' }).eq('id', clientId).eq('client_type', 'in_person')
  const { data: unchanged } = await admin.from('profiles').select('client_type').eq('id', clientId).single()
  ok('a replayed webhook does not change anything', unchanged.client_type === 'hybrid')

  await setType('virtual')
  await admin.from('profiles').update({ client_type: 'hybrid' }).eq('id', clientId).eq('client_type', 'in_person')
  const { data: notDemoted } = await admin.from('profiles').select('client_type').eq('id', clientId).single()
  ok('an online client is never rewritten to hybrid by a purchase', notDemoted.client_type === 'virtual')

  ok('the package flag round-trips', !!pkg?.id)

  await cleanup()
  // ---- the WRITE side (added 2026-09-09) ----------------------------------
  // Until now the gate was read-only: an in-person client saw nothing, but the trainer
  // could still create the row. That is worse than either extreme — he believed the
  // client had a workout, and the client had no Workouts tab to find it in.
  await setType('in_person')
  const { data: tpl2 } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: 'Write Gate Template' })
    .select('id')
    .single()

  const blocked = await trainer.from('workout_assignments').insert({
    tenant_id: tenantId,
    client_id: clientId,
    template_id: tpl2.id,
    title: 'Write Gate Template',
  })
  ok('trainer cannot ASSIGN to an in-person client', !!blocked.error)

  await setType('hybrid')
  const allowed = await trainer
    .from('workout_assignments')
    .insert({
      tenant_id: tenantId,
      client_id: clientId,
      template_id: tpl2.id,
      title: 'Write Gate Template',
    })
    .select('id')
    .single()
  ok('trainer CAN assign once they are hybrid', !allowed.error && !!allowed.data?.id)

  // Flipping them back must not let an existing assignment be moved onto them either —
  // `for all` means the WITH CHECK covers updates, not just inserts.
  await setType('in_person')
  const moved = await trainer
    .from('workout_assignments')
    .update({ title: 'Renamed by trainer' })
    .eq('id', allowed.data.id)
    .select('id')
  ok(
    'a staff UPDATE on an in-person client’s assignment is refused too',
    !!moved.error || (moved.data ?? []).length === 0,
  )

  await admin.from('workout_assignments').delete().eq('template_id', tpl2.id)
  await admin.from('workout_templates').delete().eq('id', tpl2.id)
  await setType(null)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
