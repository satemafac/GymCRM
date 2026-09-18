// Proves the exercise-anatomy boundary (the Hevy-style exercise detail page):
//   - the muscle columns are readable by members and the seed library is fully mapped
//   - the vocabulary check constraint rejects a value lib/muscles.ts doesn't know
//   - only staff edit exercises; a client cannot rewrite the anatomy
//   - an exercise from ANOTHER tenant is invisible (the detail page 404s rather than leaks)
//   - seeding is staff-only and idempotent
// (cross-client logged_sets isolation — what stops the history chart leaking — is asserted
//  in verify:workouts, which sets up a real foreign set to test against.)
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

const MUSCLES = [
  'chest','front_delts','side_delts','rear_delts','traps','upper_back','lats','lower_back',
  'biceps','triceps','forearms','abs','obliques','hip_flexors','glutes','quads','hamstrings',
  'adductors','abductors','calves','full_body',
]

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

  // Seed as the TRAINER, not the service role: seed_exercise_library gates on
  // has_tenant_role(auth.uid()), which is null for service_role, so an admin call raises
  // 'not allowed' and would leave the suite asserting against whatever happened to be in
  // the database already.
  const { error: seedErr } = await trainer.rpc('seed_exercise_library', { _tenant: tenantId })
  if (seedErr) throw new Error(`could not seed library: ${seedErr.message}`)

  // --- the seeded library carries anatomy ------------------------------------
  const { data: seeded } = await admin
    .from('exercises')
    .select('id, name, primary_muscles, secondary_muscles')
    .eq('tenant_id', tenantId)
    .eq('is_seeded', true)

  // 128 since the 2026-08-30 review: the trainer's original 127 plus `Bottoms up carry`, the
  // one movement hidden inside "KB stability series" that was not already filed elsewhere.
  // Pinned deliberately — a silent change in this number means the seed drifted.
  ok('seed library present (128)', (seeded ?? []).length === 128)
  const unmapped = (seeded ?? []).filter((e) => (e.primary_muscles ?? []).length === 0)
  ok(`every seeded exercise has a primary muscle (${unmapped.length} unmapped)`, unmapped.length === 0)

  const strays = (seeded ?? []).flatMap((e) =>
    [...(e.primary_muscles ?? []), ...(e.secondary_muscles ?? [])].filter((m) => !MUSCLES.includes(m)),
  )
  ok(`no muscle outside the vocabulary (${strays.length} strays)`, strays.length === 0)

  const overlapping = (seeded ?? []).filter((e) =>
    (e.primary_muscles ?? []).some((m) => (e.secondary_muscles ?? []).includes(m)),
  )
  ok('no exercise lists a muscle as both primary and secondary', overlapping.length === 0)

  // The trainer's sheet lists a few movements under two categories (e.g. Renegade row is
  // both Upper Body and Stability). Same movement, so the anatomy must match — they drifted
  // apart in the first mapping pass and nothing but this check would have caught it.
  const byName = new Map()
  for (const e of seeded ?? []) {
    const key = `${(e.primary_muscles ?? []).join(',')}|${(e.secondary_muscles ?? []).join(',')}`
    if (!byName.has(e.name)) byName.set(e.name, new Set())
    byName.get(e.name).add(key)
  }
  const divergent = [...byName.entries()].filter(([, keys]) => keys.size > 1).map(([n]) => n)
  ok(
    `an exercise in two categories maps identically${divergent.length ? ` (${divergent.join(', ')})` : ''}`,
    divergent.length === 0,
  )

  // --- the constraint keeps the DB and lib/muscles.ts in sync ----------------
  const { error: junkErr } = await admin
    .from('exercises')
    .insert({ tenant_id: tenantId, name: 'Junk muscle probe', category: 'Core', primary_muscles: ['not_a_muscle'] })
  ok('an unknown muscle value is rejected by the check constraint', !!junkErr)

  // --- members read, only staff write ---------------------------------------
  const { data: clientRead } = await client
    .from('exercises')
    .select('id, name, primary_muscles')
    .eq('tenant_id', tenantId)
    .limit(1)
  ok('a client CAN read exercises + their muscles', (clientRead ?? []).length === 1)

  const target = clientRead?.[0]
  const { data: clientWrite } = await client
    .from('exercises')
    .update({ primary_muscles: ['chest'] })
    .eq('id', target.id)
    .select('id')
  ok('a client CANNOT rewrite an exercise', (clientWrite ?? []).length === 0)

  const { data: staffWrite } = await trainer
    .from('exercises')
    .update({ notes: 'cue: brace before you press' })
    .eq('id', target.id)
    .select('id')
  ok('a trainer CAN edit their own exercise', (staffWrite ?? []).length === 1)

  // --- cross-tenant isolation ------------------------------------------------
  await admin.from('tenants').delete().eq('slug', 'rival-gym')
  const { data: rival } = await admin
    .from('tenants')
    .insert({ name: 'Rival Gym', slug: 'rival-gym' })
    .select('id')
    .single()
  const { data: rivalEx } = await admin
    .from('exercises')
    .insert({ tenant_id: rival.id, name: 'Secret lift', category: 'Upper Body', primary_muscles: ['chest'] })
    .select('id')
    .single()

  const { data: peek } = await client.from('exercises').select('id').eq('id', rivalEx.id)
  ok("a client CANNOT read another tenant's exercise", (peek ?? []).length === 0)
  const { data: staffPeek } = await trainer.from('exercises').select('id').eq('id', rivalEx.id)
  ok("a trainer CANNOT read another tenant's exercise", (staffPeek ?? []).length === 0)

  // The detail page charts logged_sets, so cross-client leakage there would leak history.
  // That boundary is asserted properly (with a real foreign set) in verify:workouts —
  // repeating a count comparison here would pass even with both sides empty.

  // --- seeding is staff-only and idempotent ----------------------------------
  const { error: clientSeedErr } = await client.rpc('seed_exercise_library', { _tenant: tenantId })
  ok('a client CANNOT seed the library', !!clientSeedErr)

  const { data: reseed } = await trainer.rpc('seed_exercise_library', { _tenant: tenantId })
  ok('re-seeding adds nothing (idempotent)', reseed === 0)

  // cleanup
  await admin.from('exercises').delete().eq('id', rivalEx.id)
  await admin.from('tenants').delete().eq('id', rival.id)
  await admin.from('exercises').delete().eq('name', 'Junk muscle probe')
  await admin.from('exercises').update({ notes: null }).eq('id', target.id)

  // ---- editing the muscle map (added 2026-09-17) ---------------------------
  // The trainer now edits mappings in the app instead of returning a spreadsheet. The write
  // goes through exercises_manage, which has always been staff-only — these assertions exist
  // so that stays true now that there is a form pointed at it.
  const { data: probe } = await admin
    .from('exercises')
    .insert({
      tenant_id: tenantId,
      name: `Map edit probe ${Date.now()}`,
      category: 'Core',
      primary_muscles: ['abs'],
      secondary_muscles: [],
    })
    .select('id')
    .single()

  const clientEdit = await client
    .from('exercises')
    .update({ primary_muscles: ['chest'] })
    .eq('id', probe.id)
    .select('id')
  ok(
    'a client CANNOT rewrite a muscle map',
    !!clientEdit.error || (clientEdit.data ?? []).length === 0,
  )

  const trainerEdit = await trainer
    .from('exercises')
    .update({ primary_muscles: ['lats'], secondary_muscles: ['biceps'] })
    .eq('id', probe.id)
    .select('primary_muscles, secondary_muscles')
    .single()
  ok('a trainer CAN rewrite a muscle map', trainerEdit.data?.primary_muscles?.[0] === 'lats')
  ok('and the secondary list is written too', trainerEdit.data?.secondary_muscles?.[0] === 'biceps')

  // Clearing both is a legitimate answer — a conditioning circuit that works everything and
  // nothing in particular. It must not be mistaken for "no edit was made".
  const cleared = await trainer
    .from('exercises')
    .update({ primary_muscles: [], secondary_muscles: [] })
    .eq('id', probe.id)
    .select('primary_muscles')
    .single()
  ok('a map can be cleared entirely', (cleared.data?.primary_muscles ?? null)?.length === 0)

  // The check constraint is the real guard behind the Zod schema.
  const junk = await trainer
    .from('exercises')
    .update({ primary_muscles: ['left_eyebrow'] })
    .eq('id', probe.id)
    .select('id')
  ok('an unknown muscle is refused by the database', !!junk.error)

  await admin.from('exercises').delete().eq('id', probe.id)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
