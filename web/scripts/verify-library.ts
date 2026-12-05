// The exercise library's whole-workspace reads (lib/coaching-data.ts), driven through the real
// getExercises and getExerciseCategories as the real trainer.
//
// What must hold:
//   * every exercise comes back, past PostgREST's 1000-row cap (max_rows) — the library page,
//     the workout builder's picker and the program builder all read through getExercises, and
//     a single select would stop at 1000 without an error;
//   * the pages join up: no exercise twice, none missing, in the order the screens list them
//     (category, then name), and exactly 1000 is read as 1000, not as a full page and a stop;
//   * a category of his own filed only past the 1000th row is still offered on the exercise
//     page (exercise_categories, 20261128000002), and goes when its last exercise does;
//   * a read that fails says so, rather than handing back an empty or partial library;
//   * nobody else sees the list: a trainer of another workspace gets no exercises and only the
//     standard categories, and nobody signed out can call exercise_categories.
//
// The workspace and its trainer are the suite's own (exl-<stamp>), swept by prefix at the start
// and in a finally; the last assertion compares everyone else with how the run found them.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { getExerciseCategories, getExercises } from '../src/lib/coaching-data'
import { EXERCISE_CATEGORIES } from '../src/lib/exercise-categories'

config({ path: '.env.local' })

const BASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const admin = createClient(BASE, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const mk = () => createClient(BASE, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const PREFIX = 'exl-'
const PASSWORD = 'devpassword123'
// His own heading, sorted after every standard one ('W' follows 'Upper Body') and inserted
// last, so it sits past the 1000th row whichever order the database hands the rows back in.
const OWN = 'Warm-up'
const STANDARD_COUNT = 1000
const OWN_COUNT = 100

// The loaders are typed for the server client; the browser-style client is the same API.
type Db = Parameters<typeof getExercises>[0]
const asDb = (db: SupabaseClient) => db as unknown as Db

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    for (const table of ['exercises', 'tenant_members'] as const) {
      await admin.from(table).delete().eq('tenant_id', t.id)
    }
    await admin.from('tenants').delete().eq('id', t.id)
  }
  const { data: people } = await admin.from('profiles').select('id, auth_user_id').like('email', `${PREFIX}%@untapped.dev`)
  for (const p of people ?? []) {
    if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id as string)
    await admin.from('profiles').delete().eq('id', p.id)
  }
}

/** Everyone else's rows — what the run must leave as it found them. */
async function dbState() {
  const count = async (table: string) => (await admin.from(table).select('id', { count: 'exact', head: true })).count ?? 0
  return JSON.stringify({
    tenants: await count('tenants'),
    profiles: await count('profiles'),
    members: await count('tenant_members'),
    exercises: await count('exercises'),
  })
}

async function run() {
  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const { data: t, error: tErr } = await admin.from('tenants').insert({ name: `EXL ${stamp}`, slug: `${PREFIX}${stamp}` }).select('id').single()
    if (tErr || !t) throw new Error(`tenant: ${tErr?.message}`)
    const tenantId = t.id as string

    const email = `${PREFIX}trainer-${stamp}@untapped.dev`
    const { data: u, error: uErr } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
    if (uErr || !u.user) throw new Error(`createUser ${email}: ${uErr?.message}`)
    await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: u.user.id, role: 'owner', status: 'active' })
    const trainer = mk()
    const { error: signErr } = await trainer.auth.signInWithPassword({ email, password: PASSWORD })
    if (signErr) throw new Error(`sign in: ${signErr.message}`)

    // ---- 1,100 exercises: 1,000 across the standard categories, then 100 of his own ---------
    const pad = (i: number) => String(i).padStart(4, '0')
    const rows: { tenant_id: string; name: string; category: string }[] = []
    for (let i = 0; i < STANDARD_COUNT; i++) {
      rows.push({ tenant_id: tenantId, name: `Exl ${pad(i)}`, category: EXERCISE_CATEGORIES[i % EXERCISE_CATEGORIES.length] })
    }
    for (let i = 0; i < OWN_COUNT; i++) rows.push({ tenant_id: tenantId, name: `Exl ${pad(STANDARD_COUNT + i)}`, category: OWN })
    const made: string[] = []
    for (let i = 0; i < rows.length; i += 500) {
      const { data, error } = await admin.from('exercises').insert(rows.slice(i, i + 500)).select('id')
      if (error) throw new Error(`exercises: ${error.message}`)
      made.push(...(data ?? []).map((r) => r.id as string))
    }
    ok('the fixture is 1,100 exercises', made.length === 1100)

    // The cap is real here, or nothing below is tested: one select of this workspace, as the
    // trainer, stops at 1000.
    const single = await trainer.from('exercises').select('id').eq('tenant_id', tenantId)
    ok('the fixture is past the cap — one select comes back with exactly 1000', !single.error && single.data?.length === 1000)

    // ---- getExercises, as the trainer ---------------------------------------------------------
    const all = await getExercises(asDb(trainer), tenantId)
    const ids = new Set(all.map((e) => e.id))
    ok('every one of 1,100 exercises comes back through getExercises', all.length === 1100)
    ok('no exercise twice — the pages do not overlap', ids.size === all.length)
    ok('none missing — exactly the ones made', made.every((id) => ids.has(id)))
    ok(`his own ${OWN_COUNT} "${OWN}" exercises, all past the 1000th row, are there`, all.filter((e) => e.category === OWN).length === OWN_COUNT)

    // Grouped by category in the database's order, each group by name — the order the library
    // and the picker list them in, unbroken across the page boundary.
    const runs = all.map((e) => e.category).filter((c, i, a) => i === 0 || a[i - 1] !== c)
    const expectedRuns = [...EXERCISE_CATEGORIES, OWN].sort((a, b) => a.localeCompare(b, 'en'))
    ok('grouped by category, each category once', runs.join('|') === expectedRuns.join('|'))
    ok(
      'within each category, by name',
      all.every((e, i) => i === 0 || all[i - 1].category !== e.category || all[i - 1].name < e.name),
    )
    ok('the rows are mapped, not raw', all.every((e) => typeof e.isActive === 'boolean' && Array.isArray(e.primaryMuscles)))

    // ---- getExerciseCategories, as the trainer ------------------------------------------------
    const cats = await getExerciseCategories(asDb(trainer), tenantId)
    ok(`his own category, filed only past the 1000th row, is offered`, cats.includes(OWN))
    ok('the standard categories first, in their order, then his own', cats.join('|') === [...EXERCISE_CATEGORIES, OWN].join('|'))
    const raw = await trainer.rpc('exercise_categories', { _tenant: tenantId })
    ok('exercise_categories answers with one value, not a row per exercise', !raw.error && Array.isArray(raw.data) && raw.data.length === EXERCISE_CATEGORIES.length + 1)

    // ---- exactly 1000: a full page, then an empty one ----------------------------------------
    const { error: dErr } = await admin.from('exercises').delete().eq('tenant_id', tenantId).eq('category', OWN)
    if (dErr) throw new Error(`delete: ${dErr.message}`)
    const thousand = await getExercises(asDb(trainer), tenantId)
    ok('a workspace of exactly 1000 exercises reads as 1000', thousand.length === 1000 && new Set(thousand.map((e) => e.id)).size === 1000)
    ok('his own category goes with its last exercise', !(await getExerciseCategories(asDb(trainer), tenantId)).includes(OWN))

    // ---- a failed read is an error, not an empty library -------------------------------------
    let threw = false
    try {
      await getExercises(asDb(trainer), 'not-a-uuid')
    } catch {
      threw = true
    }
    ok('a read that fails throws, rather than returning an empty library', threw)
    let catsThrew = false
    try {
      await getExerciseCategories(asDb(trainer), 'not-a-uuid')
    } catch {
      catsThrew = true
    }
    ok('…and so does a categories read that fails', catsThrew)

    // ---- who may read it ---------------------------------------------------------------------
    const other = mk()
    await other.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: PASSWORD })
    ok('a trainer of another workspace gets none of these exercises', (await getExercises(asDb(other), tenantId)).length === 0)
    ok(
      '…and only the standard categories, none of this workspace’s',
      (await getExerciseCategories(asDb(other), tenantId)).join('|') === EXERCISE_CATEGORIES.join('|'),
    )
    const nobody = await mk().rpc('exercise_categories', { _tenant: tenantId })
    ok('nobody signed out can call exercise_categories', !!nobody.error)
  } finally {
    await sweep()
  }
  ok('everyone else is as the run found them', (await dbState()) === before)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch(async (e) => {
  console.error(e)
  await sweep().catch(() => {})
  process.exit(1)
})
