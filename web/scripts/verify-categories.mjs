// Core and Stability merged into "Core/Stability" (O2, his text of 2026-10-07) — the database
// half. The pure half is verify-categories.ts.
//
// The merge is not a rename: `exercises` is unique on (tenant, name, category), so the same
// name under both categories collides, and the copy that goes may carry his clients' history.
// These fixtures are the awkward cases on purpose — a duplicate with the history on one side and
// the demo video on the other, an archived duplicate, an archived copy that owns logged sets.
//
// Runs merge_exercise_categories on a throwaway workspace (it is the function the migration ran
// on every workspace), and checks the real workspace was left merged and stays merged on reseed.
// Safe to run twice in a row.
import { readFileSync } from 'node:fs'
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

// The app's list, read from the source so this cannot drift from what the pickers offer.
const registry = [
  ...readFileSync(`${import.meta.dirname}/../src/lib/exercise-categories.ts`, 'utf8')
    .match(/EXERCISE_CATEGORIES = \[([\s\S]*?)\] as const/)[1]
    .matchAll(/'([^']+)'/g),
].map((m) => m[1])

async function run() {
  const trainer = mk(),
    client = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
  const { data: cAuth } = await client.auth.signInWithPassword({
    email: 'client@untapped.dev',
    password: 'devpassword123',
  })
  const clientId = cAuth.user.id
  const { data: home } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const stamp = Date.now()

  // ---- the real workspace, as the migration left it ------------------------
  const countIn = async (tenantId, category) =>
    (
      await admin
        .from('exercises')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('category', category)
    ).count
  ok('no exercise is left under "Core"', (await countIn(home.id, 'Core')) === 0)
  ok('none under "Stability"', (await countIn(home.id, 'Stability')) === 0)
  ok('the seeded 30 + 12 now sit together under Core/Stability', (await countIn(home.id, 'Core/Stability')) >= 42)

  const reseed = await trainer.rpc('seed_exercise_library', { _tenant: home.id })
  ok('reseeding the library adds nothing back', !reseed.error && reseed.data === 0)
  ok(
    'and resurrects neither old category',
    (await countIn(home.id, 'Core')) === 0 && (await countIn(home.id, 'Stability')) === 0,
  )
  const { data: seededCats } = await admin
    .from('exercises')
    .select('category')
    .eq('tenant_id', home.id)
    .eq('is_seeded', true)
  const strays = [...new Set((seededCats ?? []).map((r) => r.category))].filter((c) => !registry.includes(c))
  ok(`every seeded exercise is filed under a category the app offers${strays.length ? ` (${strays})` : ''}`, strays.length === 0)

  // ---- the merge, on a throwaway workspace ---------------------------------
  const { data: ws } = await admin
    .from('tenants')
    .insert({ name: `Merge Test ${stamp}`, slug: `merge-test-${stamp}` })
    .select('id')
    .single()
  const tid = ws.id
  const ex = async (name, category, extra = {}) =>
    (
      await admin
        .from('exercises')
        .insert({ tenant_id: tid, name, category, ...extra })
        .select('id')
        .single()
    ).data.id

  // Plank under both: history on the Core copy, the video and muscle map on the Stability one.
  // The Stability copy is made FIRST, so "keep the oldest" and "keep the one with history"
  // pick different rows — only the right rule passes.
  const plankStab = await ex(`Plank ${stamp}`, 'Stability', {
    video_url: 'https://youtu.be/hWrcGjjd9VU',
    primary_muscles: ['abs'],
    secondary_muscles: ['obliques'],
  })
  const plankCore = await ex(`Plank ${stamp}`, 'Core')
  const birdDog = await ex(`Bird dog ${stamp}`, 'Stability')
  const squat = await ex(`Squat ${stamp}`, 'Lower Body')
  // Already filed under the new name by hand, plus an archived duplicate under the old one.
  const deadBugNew = await ex(`Dead bug ${stamp}`, 'Core/Stability')
  const deadBugOld = await ex(`Dead bug ${stamp}`, 'Core', { is_active: false })
  // An archived copy that owns a logged set, beside an active copy that owns nothing.
  const hollowArchived = await ex(`Hollow hold ${stamp}`, 'Core', { is_active: false })
  const hollowActive = await ex(`Hollow hold ${stamp}`, 'Stability')

  const { data: tpl } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tid, name: `Merge Workout ${stamp}` })
    .select('id')
    .single()
  const { data: items } = await admin
    .from('workout_template_items')
    .insert([
      { tenant_id: tid, template_id: tpl.id, exercise_id: plankCore, position: 0, sets: 3 },
      { tenant_id: tid, template_id: tpl.id, exercise_id: plankStab, position: 1, sets: 2 },
    ])
    .select('id')
  const { data: asg } = await admin
    .from('workout_assignments')
    .insert({ tenant_id: tid, client_id: clientId, template_id: tpl.id, title: 'Merge Workout', status: 'completed' })
    .select('id')
    .single()
  const set = (exerciseId, n) => ({
    tenant_id: tid,
    assignment_id: asg.id,
    exercise_id: exerciseId,
    client_set_id: `merge-${stamp}-${n}`,
    set_number: n,
    reps: 30,
  })
  await admin.from('logged_sets').insert([set(plankCore, 1), set(plankCore, 2), set(hollowArchived, 3)])

  const homeBefore = (await admin.from('exercises').select('id').eq('tenant_id', home.id)).data.length

  const byTrainer = await trainer.rpc('merge_exercise_categories', {
    _tenant: tid,
    _from: ['Core', 'Stability'],
    _into: 'Core/Stability',
  })
  ok('a trainer CANNOT run a merge (it rewrites history across a workspace)', !!byTrainer.error)

  const run1 = await admin.rpc('merge_exercise_categories', {
    _tenant: tid,
    _from: ['Core', 'Stability'],
    _into: 'Core/Stability',
  })
  const r1 = run1.data?.[0]
  ok('the merge runs', !run1.error && !!r1)
  ok('three duplicates were folded in (Plank, Dead bug, Hollow hold)', r1?.merged === 3)

  const byId = async (id) =>
    (await admin.from('exercises').select('id, name, category, video_url, primary_muscles, secondary_muscles, is_active').eq('id', id).maybeSingle()).data
  const plank = await byId(plankCore)
  ok('the Plank with the history survives', !!plank && plank.category === 'Core/Stability')
  ok('the other Plank is gone', (await byId(plankStab)) === null)
  ok('the survivor took the demo video only the other one had', plank?.video_url === 'https://youtu.be/hWrcGjjd9VU')
  ok(
    'and its muscle map, primary and secondary together',
    JSON.stringify(plank?.primary_muscles) === '["abs"]' && JSON.stringify(plank?.secondary_muscles) === '["obliques"]',
  )
  const { data: itemRows } = await admin.from('workout_template_items').select('exercise_id').in('id', items.map((i) => i.id))
  ok('both workout rows now point at the survivor', (itemRows ?? []).every((r) => r.exercise_id === plankCore))
  const { data: setRows } = await admin.from('logged_sets').select('exercise_id, client_set_id').eq('assignment_id', asg.id)
  ok('the logged history still points at the survivor', setRows?.filter((s) => s.exercise_id === plankCore).length === 2)

  ok('Bird dog moved to Core/Stability', (await byId(birdDog))?.category === 'Core/Stability')
  ok('Squat (Lower Body) was not touched', (await byId(squat))?.category === 'Lower Body')
  ok('an active Dead bug wins over an archived one', !!(await byId(deadBugNew)) && (await byId(deadBugOld)) === null)
  const hollow = await byId(hollowActive)
  ok('an active Hollow hold wins over an archived one, even one with history', !!hollow && (await byId(hollowArchived)) === null)
  ok(
    'and the archived one’s logged set moved onto it — nothing a client did is lost',
    setRows?.some((s) => s.client_set_id === `merge-${stamp}-3` && s.exercise_id === hollowActive),
  )
  ok('no Core or Stability is left in that workspace', (await countIn(tid, 'Core')) === 0 && (await countIn(tid, 'Stability')) === 0)

  const homeAfter = (await admin.from('exercises').select('id').eq('tenant_id', home.id)).data.length
  ok('a merge scoped to one workspace leaves every other alone', homeAfter === homeBefore)

  const run2 = await admin.rpc('merge_exercise_categories', {
    _tenant: tid,
    _from: ['Core', 'Stability'],
    _into: 'Core/Stability',
  })
  ok('running it again changes nothing', run2.data?.[0]?.merged === 0 && run2.data?.[0]?.recategorised === 0)

  const blank = await admin.rpc('merge_exercise_categories', { _tenant: tid, _from: ['Cardio'], _into: '  ' })
  ok('a merge into a blank category is refused', !!blank.error)

  // ---- cleanup -------------------------------------------------------------
  await admin.from('logged_sets').delete().eq('assignment_id', asg.id)
  await admin.from('workout_assignments').delete().eq('id', asg.id)
  await admin.from('workout_template_items').delete().eq('template_id', tpl.id)
  await admin.from('workout_templates').delete().eq('id', tpl.id)
  await admin.from('exercises').delete().eq('tenant_id', tid)
  await admin.from('tenants').delete().eq('id', tid)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
