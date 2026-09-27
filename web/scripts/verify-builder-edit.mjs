// Editing a workout in place — Terrence's 2026-09 feedback.
//
//   "there's no functions for me to just edit block one, I would have to delete block one and
//    then redo block one instead of being able to edit the sets the reps"
//
// The builder could add, remove and reorder a row and nothing else. This proves the row edit,
// the exercise edit, and — the part with a real security property — that a row can never be
// pointed at another workspace's exercise, whether by adding or by the new swap.
//
// Assertions run as the role the app runs as; the service role only sets up fixtures and reads
// ground truth.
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

async function run() {
  const trainer = mk(),
    client = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const stamp = Date.now()

  // Two of our own exercises, and one belonging to ANOTHER workspace.
  const mkEx = async (tid, name) =>
    (await admin.from('exercises').insert({ tenant_id: tid, name, category: 'Core' }).select('id').single()).data.id
  const squat = await mkEx(tenantId, `Edit Squat ${stamp}`)
  const lunge = await mkEx(tenantId, `Edit Lunge ${stamp}`)

  const { data: other } = await admin
    .from('tenants')
    .insert({ name: `Rival ${stamp}`, slug: `rival-${stamp}` })
    .select('id')
    .single()
  const foreign = await mkEx(other.id, `Rival Secret Move ${stamp}`)

  const { data: tpl } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: `Edit Test ${stamp}` })
    .select('id')
    .single()

  // ---- the cross-workspace guard, on ADD --------------------------------
  const addForeign = await trainer
    .from('workout_template_items')
    .insert({ tenant_id: tenantId, template_id: tpl.id, exercise_id: foreign, sets: 3, position: 0 })
    .select('id')
  ok('a row CANNOT be added pointing at another workspace’s exercise', !!addForeign.error)

  const { data: row } = await trainer
    .from('workout_template_items')
    .insert({ tenant_id: tenantId, template_id: tpl.id, exercise_id: squat, sets: 3, reps: '10', position: 0 })
    .select('id, position')
    .single()
  ok('a row can be added with our own exercise', !!row?.id)
  const { data: row2 } = await trainer
    .from('workout_template_items')
    .insert({ tenant_id: tenantId, template_id: tpl.id, exercise_id: lunge, sets: 2, position: 1 })
    .select('id')
    .single()

  // ---- editing a row: the actual complaint -------------------------------
  const edit = await trainer
    .from('workout_template_items')
    .update({ sets: 4, reps: '8', weight: '135 lb', rest_seconds: 90, group_label: 'A1', notes: 'Pause' })
    .eq('id', row.id)
    .select('id, sets, reps, weight, rest_seconds, group_label, notes, position')
    .single()
  ok('a trainer can edit a row’s sets and reps in place', edit.data?.sets === 4 && edit.data?.reps === '8')
  ok('and its weight, rest, group and note', edit.data?.weight === '135 lb' && edit.data?.rest_seconds === 90 && edit.data?.group_label === 'A1' && edit.data?.notes === 'Pause')
  ok('it keeps the same row id — nothing was deleted and re-added', edit.data?.id === row.id)
  ok('and it keeps its place in the order', edit.data?.position === row.position)

  // ---- swapping the exercise --------------------------------------------
  const swap = await trainer
    .from('workout_template_items')
    .update({ exercise_id: lunge })
    .eq('id', row.id)
    .select('exercise_id, sets')
    .single()
  ok('the exercise can be swapped for another of ours', swap.data?.exercise_id === lunge)
  ok('and the prescription survives the swap', swap.data?.sets === 4)

  const swapForeign = await trainer
    .from('workout_template_items')
    .update({ exercise_id: foreign })
    .eq('id', row.id)
    .select('id')
  ok('the exercise CANNOT be swapped for another workspace’s', !!swapForeign.error)
  const { data: afterBad } = await admin.from('workout_template_items').select('exercise_id').eq('id', row.id).single()
  ok('and the refused swap changed nothing', afterBad.exercise_id === lunge)

  // ---- the guard does not get in the way of ordinary work -----------------
  // Reordering rewrites `position` on every move; the trigger only watches exercise_id and
  // tenant_id, so a move must not be re-checked or refused.
  const move = await trainer.from('workout_template_items').update({ position: 5 }).eq('id', row2.id).select('position').single()
  ok('reordering still works — the guard ignores position changes', move.data?.position === 5)

  // ---- clients cannot edit programming ------------------------------------
  const clientEdit = await client.from('workout_template_items').update({ sets: 99 }).eq('id', row.id).select('id')
  ok('a client CANNOT edit a workout row', !!clientEdit.error || (clientEdit.data ?? []).length === 0)

  // ---- editing the exercise itself ---------------------------------------
  const rename = await trainer
    .from('exercises')
    .update({ name: `Walking Lunge ${stamp}`, video_url: 'https://youtu.be/hWrcGjjd9VU' })
    .eq('id', lunge)
    .select('name, video_url')
    .single()
  ok('a trainer can rename an exercise', rename.data?.name === `Walking Lunge ${stamp}`)
  ok('and set its demo video', rename.data?.video_url === 'https://youtu.be/hWrcGjjd9VU')

  // The rename is visible through the workout row, which is what "changes it everywhere" means.
  const { data: viaRow } = await trainer
    .from('workout_template_items')
    .select('exercises(name)')
    .eq('id', row.id)
    .single()
  ok('the rename shows up in every workout that uses it', viaRow?.exercises?.name === `Walking Lunge ${stamp}`)

  const clientRename = await client.from('exercises').update({ name: 'hacked' }).eq('id', lunge).select('id')
  ok('a client CANNOT rename an exercise', !!clientRename.error || (clientRename.data ?? []).length === 0)

  const dup = await trainer.from('exercises').update({ name: `Edit Squat ${stamp}` }).eq('id', lunge).select('id')
  ok('renaming onto an existing name in the same category is refused', !!dup.error)

  // ---- cleanup -------------------------------------------------------------
  await admin.from('workout_template_items').delete().eq('template_id', tpl.id)
  await admin.from('workout_templates').delete().eq('id', tpl.id)
  await admin.from('exercises').delete().in('id', [squat, lunge, foreign])
  await admin.from('tenants').delete().eq('id', other.id)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
