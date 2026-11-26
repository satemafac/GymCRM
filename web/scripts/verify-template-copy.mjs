// Renaming and copying a workout — O1 from the 2026-10-04 meeting, and the copy primitive
// Programs is built on (competitor-ux-notes §8a, directive 8).
//
// Two properties carry the weight here:
//   * a copy is a faithful, independent duplicate, made only by staff of the workout's own
//     workspace, and callable by the service role (the next caller is programme provisioning);
//   * a rename reaches workouts nobody has started and never rewrites history — including for
//     a client switched to in-person, whose rows the trainer is otherwise forbidden to write.
//
// Assertions run as the role the app runs as; the service role only sets up fixtures and reads
// ground truth. Safe to run twice in a row: every fixture is stamped and removed at the end.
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

// tempo, intensity_pct and rpe since O9 step 1 (20261119000001): his spec's numbers must survive
// every copy, or a program's percentages vanish on the way to the client.
const ROW_FIELDS = 'exercise_id, position, group_label, sets, reps, weight, rest_seconds, tempo, intensity_pct, rpe, tier, notes'
const rowsOf = async (templateId) =>
  (
    await admin
      .from('workout_template_items')
      .select(`id, ${ROW_FIELDS}`)
      .eq('template_id', templateId)
      .order('position')
  ).data ?? []
// A row as its prescription, without its id — what must be identical in a faithful copy.
const strip = (r) => JSON.stringify(ROW_FIELDS.split(', ').map((k) => r[k]))

// Everything this suite makes carries a 13-digit stamp. Until 2026-11-26 it cleaned up only by the
// ids it collected, at the very end, so a run that crashed (a broken fixture, a red guard) left its
// "Copy Squat" exercises filed under "Core" in the seed workspace, and verify:categories went red
// two suites later. The sweep finds every run's leftovers by name and runs first and on any crash.
const STAMP = '[0-9]{13}'
async function sweep() {
  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').maybeSingle()
  if (t) {
    await admin.from('workout_assignments').delete().eq('tenant_id', t.id)
      .filter('title', 'match', `^(At home workouts|Day 1|Day 2) ${STAMP}$`)
    const named = await admin.from('workout_templates').select('id').eq('tenant_id', t.id)
      .filter('name', 'match', `^(At home workouts|Day 1|Day 2|Svc) ${STAMP}( \\(copy\\))?$`)
    const long = await admin.from('workout_templates').select('id').eq('tenant_id', t.id)
      .filter('name', 'match', `^L{50,}${STAMP}`)
    const ids = [...(named.data ?? []), ...(long.data ?? [])].map((r) => r.id)
    if (ids.length) {
      await admin.from('workout_template_items').delete().in('template_id', ids)
      await admin.from('workout_templates').delete().in('id', ids)
    }
    await admin.from('exercises').delete().eq('tenant_id', t.id).filter('name', 'match', `^Copy (Squat|Row) ${STAMP}$`)
  }
  const { data: rivals } = await admin.from('tenants').select('id').like('slug', 'rival-copy-%')
  for (const r of rivals ?? []) {
    const { data: tpls } = await admin.from('workout_templates').select('id').eq('tenant_id', r.id)
    const ids = (tpls ?? []).map((x) => x.id)
    if (ids.length) {
      await admin.from('workout_template_items').delete().in('template_id', ids)
      await admin.from('workout_templates').delete().in('id', ids)
    }
    await admin.from('exercises').delete().eq('tenant_id', r.id)
    await admin.from('tenants').delete().eq('id', r.id)
  }
}

async function run() {
  await sweep()
  const trainer = mk(),
    client = mk(),
    anon = mk()
  const { data: tAuth } = await trainer.auth.signInWithPassword({
    email: 'trainer@untapped.dev',
    password: 'devpassword123',
  })
  const { data: cAuth } = await client.auth.signInWithPassword({
    email: 'client@untapped.dev',
    password: 'devpassword123',
  })
  const trainerId = tAuth.user.id
  const clientId = cAuth.user.id

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const stamp = Date.now()

  const mkEx = async (tid, name) =>
    (await admin.from('exercises').insert({ tenant_id: tid, name, category: 'Core' }).select('id').single())
      .data.id
  const squat = await mkEx(tenantId, `Copy Squat ${stamp}`)
  const row = await mkEx(tenantId, `Copy Row ${stamp}`)

  const { data: src } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: `At home workouts ${stamp}`, notes: 'Warm up first' })
    .select('id')
    .single()
  await admin.from('workout_template_items').insert([
    { tenant_id: tenantId, template_id: src.id, exercise_id: squat, position: 0, group_label: 'A1', sets: 4, reps: '8-10', weight: '135 lb', rest_seconds: 90, tempo: '3-1-X-0', intensity_pct: 72.5, rpe: 8.5, tier: 'accessory', notes: 'Pause at the bottom' },
    { tenant_id: tenantId, template_id: src.id, exercise_id: row, position: 1, group_label: 'A2', sets: 3, reps: 'AMRAP', weight: null, rest_seconds: 0, tier: 'primary', notes: null },
  ])
  const srcRows = await rowsOf(src.id)

  const made = []

  // ---- copying -------------------------------------------------------------
  const copy = await trainer.rpc('copy_workout_template', { _template: src.id })
  ok('a trainer can copy a workout', !copy.error && typeof copy.data === 'string')
  made.push(copy.data)
  const { data: copied } = await admin
    .from('workout_templates')
    .select('tenant_id, name, notes, created_by')
    .eq('id', copy.data)
    .single()
  ok('the copy is named "<name> (copy)"', copied?.name === `At home workouts ${stamp} (copy)`)
  ok('it carries the note for the client', copied?.notes === 'Warm up first')
  ok('it lands in the same workspace', copied?.tenant_id === tenantId)
  ok('it records who made it', copied?.created_by === trainerId)

  const copyRows = await rowsOf(copy.data)
  ok('every row comes across', copyRows.length === srcRows.length && srcRows.length === 2)
  ok(
    'each row keeps its exercise, order, superset group and full prescription',
    copyRows.map(strip).join('|') === srcRows.map(strip).join('|'),
  )
  ok('the rows are new rows, not the same ones', copyRows.every((r) => !srcRows.some((s) => s.id === r.id)))

  await trainer.from('workout_template_items').update({ sets: 5, reps: '5' }).eq('id', copyRows[0].id)
  const srcAfter = await rowsOf(src.id)
  ok('editing the copy leaves the original alone', srcAfter[0].sets === 4 && srcAfter[0].reps === '8-10')

  const named = await trainer.rpc('copy_workout_template', { _template: src.id, _name: `Day 2 ${stamp}` })
  made.push(named.data)
  const { data: namedRow } = await admin.from('workout_templates').select('name').eq('id', named.data).single()
  ok('a copy can be given its own name', namedRow?.name === `Day 2 ${stamp}`)

  const blank = await trainer.rpc('copy_workout_template', { _template: src.id, _name: '   ' })
  made.push(blank.data)
  const { data: blankRow } = await admin.from('workout_templates').select('name').eq('id', blank.data).single()
  ok('a blank name falls back to "(copy)"', blankRow?.name === `At home workouts ${stamp} (copy)`)

  const longName = `${'L'.repeat(100)}${stamp}`.slice(0, 120)
  const { data: longTpl } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: longName })
    .select('id')
    .single()
  const longCopy = await trainer.rpc('copy_workout_template', { _template: longTpl.id })
  made.push(longTpl.id, longCopy.data)
  const { data: longRow } = await admin.from('workout_templates').select('name').eq('id', longCopy.data).single()
  ok(
    'a 120-character name still fits, and keeps its "(copy)" marker',
    longRow?.name.length <= 120 && longRow?.name.endsWith(' (copy)'),
  )
  ok('an empty workout copies to an empty workout', (await rowsOf(longCopy.data)).length === 0)

  // ---- who may copy --------------------------------------------------------
  const before = (await admin.from('workout_templates').select('id').eq('tenant_id', tenantId)).data.length
  const byClient = await client.rpc('copy_workout_template', { _template: src.id })
  ok('a client CANNOT copy a workout', !!byClient.error)
  const byAnon = await anon.rpc('copy_workout_template', { _template: src.id })
  ok('a signed-out caller CANNOT copy a workout', !!byAnon.error)
  const after = (await admin.from('workout_templates').select('id').eq('tenant_id', tenantId)).data.length
  ok('and the refused copies left nothing behind', after === before)

  const { data: rival } = await admin
    .from('tenants')
    .insert({ name: `Rival ${stamp}`, slug: `rival-copy-${stamp}` })
    .select('id')
    .single()
  const rivalEx = await mkEx(rival.id, `Rival Move ${stamp}`)
  const { data: rivalTpl } = await admin
    .from('workout_templates')
    .insert({ tenant_id: rival.id, name: `Rival Secret ${stamp}` })
    .select('id')
    .single()
  await admin
    .from('workout_template_items')
    .insert({ tenant_id: rival.id, template_id: rivalTpl.id, exercise_id: rivalEx, sets: 3, position: 0 })
  const steal = await trainer.rpc('copy_workout_template', { _template: rivalTpl.id })
  ok('a trainer CANNOT copy another workspace’s workout', !!steal.error)
  const { data: stolen } = await admin
    .from('workout_templates')
    .select('id')
    .ilike('name', `Rival Secret ${stamp}%`)
  ok('and no copy appeared in either workspace', (stolen ?? []).length === 1)

  const bySvc = await admin.rpc('copy_workout_template', { _template: src.id, _name: `Svc ${stamp}` })
  made.push(bySvc.data)
  ok('the service role can copy (programme provisioning runs as it)', !bySvc.error && !!bySvc.data)

  // ---- renaming: the title follows upcoming workouts, never history ---------
  const assign = async (status, extra = {}) =>
    (
      await admin
        .from('workout_assignments')
        .insert({ tenant_id: tenantId, client_id: clientId, template_id: src.id, title: `At home workouts ${stamp}`, status, ...extra })
        .select('id')
        .single()
    ).data.id
  const upcoming = await assign('assigned', { scheduled_on: '2099-01-05' })
  const undated = await assign('assigned')
  const started = await assign('in_progress')
  const finished = await assign('completed', { completed_at: new Date().toISOString() })
  const skipped = await assign('skipped')
  const { data: other } = await admin
    .from('workout_assignments')
    .insert({ tenant_id: tenantId, client_id: clientId, template_id: named.data, title: `Day 2 ${stamp}`, status: 'assigned' })
    .select('id')
    .single()
  const titleOf = async (id) =>
    (await admin.from('workout_assignments').select('title').eq('id', id).single()).data.title

  const rename = await trainer
    .from('workout_templates')
    .update({ name: `Day 1 ${stamp}` })
    .eq('id', src.id)
    .select('name')
  ok('a trainer can rename a workout', !rename.error && rename.data?.[0]?.name === `Day 1 ${stamp}`)
  ok('a scheduled, not-started workout shows the new name', (await titleOf(upcoming)) === `Day 1 ${stamp}`)
  ok('so does an undated one', (await titleOf(undated)) === `Day 1 ${stamp}`)
  ok('one in progress keeps the name it was started under', (await titleOf(started)) === `At home workouts ${stamp}`)
  ok('a finished one keeps its name — history is a fact', (await titleOf(finished)) === `At home workouts ${stamp}`)
  ok('a skipped one keeps its name', (await titleOf(skipped)) === `At home workouts ${stamp}`)
  ok('a different workout’s assignments are untouched', (await titleOf(other.id)) === `Day 2 ${stamp}`)

  // Changing only the note must not fire the sync — the trigger watches the name.
  await admin.from('workout_assignments').update({ title: `Custom ${stamp}` }).eq('id', upcoming)
  await trainer.from('workout_templates').update({ notes: 'New note' }).eq('id', src.id)
  ok('editing only the note leaves titles alone', (await titleOf(upcoming)) === `Custom ${stamp}`)

  // A client moved to in-person after being assigned still has the row, and the trainer may not
  // write to it (20260909000002). The rename must neither fail on it nor skip it.
  const { data: prof } = await admin.from('profiles').select('client_type').eq('id', clientId).single()
  await admin.from('profiles').update({ client_type: 'in_person' }).eq('id', clientId)
  const rename2 = await trainer
    .from('workout_templates')
    .update({ name: `Day One ${stamp}` })
    .eq('id', src.id)
    .select('name')
  ok(
    'renaming still works when one of the clients is now in-person',
    !rename2.error && rename2.data?.[0]?.name === `Day One ${stamp}`,
  )
  ok('and that client’s upcoming workout follows it too', (await titleOf(undated)) === `Day One ${stamp}`)
  await admin.from('profiles').update({ client_type: prof.client_type }).eq('id', clientId)

  const byClientRename = await client.from('workout_templates').update({ name: 'hacked' }).eq('id', src.id).select('id')
  ok('a client CANNOT rename a workout', !!byClientRename.error || (byClientRename.data ?? []).length === 0)
  ok('and their attempt changed no titles', (await titleOf(undated)) === `Day One ${stamp}`)

  // ---- cleanup -------------------------------------------------------------
  await admin.from('workout_assignments').delete().in('id', [upcoming, undated, started, finished, skipped, other.id])
  const templates = [src.id, ...made.filter(Boolean)]
  await admin.from('workout_template_items').delete().in('template_id', templates)
  await admin.from('workout_templates').delete().in('id', templates)
  await admin.from('workout_template_items').delete().eq('template_id', rivalTpl.id)
  await admin.from('workout_templates').delete().eq('id', rivalTpl.id)
  await admin.from('exercises').delete().in('id', [squat, row, rivalEx])
  await admin.from('tenants').delete().eq('id', rival.id)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch(async (e) => {
  console.error(e)
  await sweep()
  process.exit(1)
})
