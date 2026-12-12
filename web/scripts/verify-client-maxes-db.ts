// A client's maxes, entered by the trainer (20261206000001) — his spreadsheet's "Current maxes" in
// the app — as the real roles.
//
// What must hold:
//   * the max a % is a percentage of is HIS number when he has entered one, even when the client's
//     logged sets say more; with none, the best Epley estimate of their last 90 days, as before;
//     a lift with an entered max and no sets has a max; one with neither has none;
//   * the player's loader and its words follow: 75% of a 225 lb max reads "≈ 170 lb";
//   * one max per lift: saving again replaces it; removing it falls back on their sets;
//   * staff write; the client reads their own and writes nothing; another client, another
//     workspace's trainer and nobody signed out see none;
//   * the database refuses a lift from another workspace, a "client" who isn't on the roster, and a
//     max of nothing or over 600 kg;
//   * pounds survive the trip to kg and back to the half pound, and the form's schema holds its limits.
//
// The studios are the suite's own (cm-<stamp>), swept by prefix at the start and in a finally; the
// last assertion compares everyone else with how the run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { getEstimatedMaxes } from '../src/lib/coaching-data'
import { getClientMaxes, maxLb, maxLbText } from '../src/lib/client-maxes'
import { prescriptionParts } from '../src/lib/prescription'
import { lbToKg } from '../src/lib/units'
import { clientMaxSchema } from '../src/lib/validators'

config({ path: '.env.local' })

const BASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const admin = createClient(BASE, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const mk = () => createClient(BASE, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean, got?: unknown) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond || got === undefined ? '' : `   got: ${JSON.stringify(got)}`}`)
}

const PREFIX = 'cm-'
const PASSWORD = 'devpassword123'
const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()
const TABLES = ['tenants', 'profiles', 'exercises', 'workout_templates', 'workout_assignments', 'logged_sets', 'client_maxes'] as const

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    // client_maxes cascade from their exercise and client; sets from their assignment.
    for (const table of ['client_maxes', 'workout_assignments', 'workout_templates', 'exercises', 'tenant_members'] as const) {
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

async function dbState() {
  const count = async (table: string) => (await admin.from(table).select('id', { count: 'exact', head: true })).count ?? 0
  const out: Record<string, number> = {}
  for (const t of TABLES) out[t] = await count(t)
  return JSON.stringify(out)
}

async function run() {
  // ---- pounds, kg and the form (pure) --------------------------------------------------------------
  let trips = 0
  for (let lb = 45; lb <= 1300; lb += 0.5) if (maxLb(lbToKg(lb)) === lb) trips++
  ok('every max from 45 to 1300 lb in half pounds comes back as typed after kg', trips === (1300 - 45) * 2 + 1, trips)
  ok('225 reads "225" and 227.5 reads "227.5"', maxLbText(lbToKg(225)) === '225' && maxLbText(lbToKg(227.5)) === '227.5')
  const id = '00000000-0000-4000-8000-000000000000'
  const form = (extra: Record<string, unknown>) => clientMaxSchema.safeParse({ clientId: id, exerciseId: id, maxLb: '225', ...extra }).success
  ok('the form takes a max in pounds, with or without a date', form({}) && form({ testedOn: '2026-11-03' }))
  ok('…and refuses nothing, a negative, over 1300 lb, a word and a bad date',
    !form({ maxLb: '0' }) && !form({ maxLb: '-5' }) && !form({ maxLb: '1350' }) && !form({ maxLb: 'heavy' }) && !form({ testedOn: '11/3/2026' }))

  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const studio = async (tag: string) => {
      const { data, error } = await admin.from('tenants').insert({ name: `CM ${tag} ${stamp}`, slug: `${PREFIX}${tag}-${stamp}`, policies: {} }).select('id').single()
      if (error || !data) throw new Error(`tenant: ${error?.message}`)
      return data.id as string
    }
    const tenantId = await studio('a')
    const otherTenant = await studio('b')
    const login = async (who: string, role: 'owner' | 'client', tenant = tenantId) => {
      const email = `${PREFIX}${who}-${stamp}@untapped.dev`
      const { data: u, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
      if (error || !u.user) throw new Error(`createUser: ${error?.message}`)
      await admin.from('tenant_members').insert({ tenant_id: tenant, user_id: u.user.id, role, status: 'active' })
      const db = mk()
      await db.auth.signInWithPassword({ email, password: PASSWORD })
      return { db, id: u.user.id }
    }
    const owner = await login('owner', 'owner')
    const client = await login('client', 'client')
    const other = await login('other', 'client')
    const stranger = await login('stranger', 'owner', otherTenant)

    const exercise = async (name: string, tenant = tenantId) =>
      (await admin.from('exercises').insert({ tenant_id: tenant, name: `${name} ${stamp}`, category: 'Upper Body' }).select('id').single()).data!.id as string
    const squat = await exercise('CM Squat')
    const bench = await exercise('CM Bench')
    const deadlift = await exercise('CM Deadlift')
    const foreignLift = await exercise('CM Foreign', otherTenant)

    // The client's logged squats: 3 × 110 kg is an Epley estimate of 121 kg.
    const { data: tpl } = await admin.from('workout_templates').insert({ tenant_id: tenantId, name: `CM ${stamp}` }).select('id').single()
    const { data: a } = await admin.from('workout_assignments')
      .insert({ tenant_id: tenantId, client_id: client.id, template_id: tpl!.id, title: `CM ${stamp}` }).select('id').single()
    const sets = await admin.from('logged_sets').insert([
      { tenant_id: tenantId, assignment_id: a!.id, exercise_id: squat, client_set_id: 'cm-1', set_number: 1, reps: 3, weight_kg: 110, performed_at: ago(10), completed: true, set_type: 'working' },
    ])
    if (sets.error) throw new Error(`sets: ${sets.error.message}`)

    const maxesOf = async (db: ReturnType<typeof mk>, who = client.id) => {
      const { data, error } = await db.rpc('estimated_maxes', { _tenant: tenantId, _client: who, _exercises: [squat, bench, deadlift], _exclude_assignment: null })
      if (error) return { error: error.message }
      return Object.fromEntries(((data ?? []) as { exercise_id: string; max_kg: number }[]).map((r) => [r.exercise_id, Number(r.max_kg)]))
    }
    const m0 = (await maxesOf(client.db)) as Record<string, number>
    ok('with nothing entered, the squat max is their logged estimate (121 kg) and the others have none',
      m0[squat] === 121 && !(bench in m0) && !(deadlift in m0), m0)

    // ---- the trainer enters maxes ------------------------------------------------------------------
    const put = (db: ReturnType<typeof mk>, exerciseId: string, lb: number, extra: Record<string, unknown> = {}) =>
      db.from('client_maxes').upsert(
        { tenant_id: tenantId, client_id: client.id, exercise_id: exerciseId, max_kg: lbToKg(lb), tested_on: '2026-11-03', ...extra },
        { onConflict: 'tenant_id,client_id,exercise_id' },
      ).select('id')
    const s1 = await put(owner.db, squat, 225) // 102.06 kg — under their logged 121
    const b1 = await put(owner.db, bench, 185)
    ok('the trainer saves a squat and a bench max', !s1.error && !b1.error, [s1.error?.message, b1.error?.message])
    const m1 = (await maxesOf(client.db)) as Record<string, number>
    ok('his squat max wins over their higher logged estimate (102.06 kg, not 121)', m1[squat] === lbToKg(225), m1)
    ok('a lift with his max and no sets has one; a lift with neither still has none', m1[bench] === lbToKg(185) && !(deadlift in m1), m1)

    const loaded = await getEstimatedMaxes(client.db as never, { tenantId, clientId: client.id, exerciseIds: [squat, bench], excludeAssignmentId: a!.id })
    ok('the player’s loader returns his numbers', loaded[squat] === lbToKg(225) && loaded[bench] === lbToKg(185), loaded)
    ok('and 75% of a 225 lb max reads "75% of max ≈ 170 lb"',
      prescriptionParts({ intensityPct: 75, rpe: null, tempo: null }, loaded[squat])[0] === '75% of max ≈ 170 lb',
      prescriptionParts({ intensityPct: 75, rpe: null, tempo: null }, loaded[squat]))

    const s2 = await put(owner.db, squat, 245)
    const rows = (await admin.from('client_maxes').select('id, max_kg').eq('client_id', client.id).eq('exercise_id', squat)).data ?? []
    ok('saving the squat again replaces it — one max per lift', !s2.error && rows.length === 1 && Number(rows[0].max_kg) === lbToKg(245), rows)

    const listed = await getClientMaxes(owner.db as never, tenantId, client.id)
    ok('the client page’s loader lists them by name, in kg, with the date',
      listed.map((m) => m.exerciseName).join('|') === `CM Bench ${stamp}|CM Squat ${stamp}` && listed[1].maxKg === lbToKg(245) && listed[1].testedOn === '2026-11-03',
      listed)

    // ---- who may read and write --------------------------------------------------------------------
    const own = await client.db.from('client_maxes').select('id').eq('client_id', client.id)
    ok('the client reads their own maxes', !own.error && own.data?.length === 2)
    const selfSet = await put(client.db, deadlift, 600)
    ok('…and cannot set one', !!selfSet.error)
    const raise = await client.db.from('client_maxes').update({ max_kg: 300 }).eq('client_id', client.id).select('id')
    const drop = await client.db.from('client_maxes').delete().eq('client_id', client.id).select('id')
    ok('…nor change or remove one', (raise.data ?? []).length === 0 && (drop.data ?? []).length === 0)
    ok('another client reads none of them', ((await other.db.from('client_maxes').select('id').eq('client_id', client.id)).data ?? []).length === 0)
    ok('…nor gets them as a max', JSON.stringify(await maxesOf(other.db)) === JSON.stringify({}))
    ok('another workspace’s trainer reads none', ((await stranger.db.from('client_maxes').select('id').eq('client_id', client.id)).data ?? []).length === 0)
    ok('…and cannot write one here', !!(await put(stranger.db, deadlift, 300)).error)
    ok('nobody signed out reads any', ((await mk().from('client_maxes').select('id')).data ?? []).length === 0)

    // ---- what the database refuses -----------------------------------------------------------------
    const foreign = await put(owner.db, foreignLift, 200)
    ok('a lift from another workspace', /not this workspace/i.test(foreign.error?.message ?? ''), foreign.error?.message)
    const notAClient = await owner.db.from('client_maxes')
      .insert({ tenant_id: tenantId, client_id: owner.id, exercise_id: deadlift, max_kg: 100 }).select('id')
    ok('a "client" who isn’t on the roster as one', /not on this roster/i.test(notAClient.error?.message ?? ''), notAClient.error?.message)
    ok('a max of nothing, or over 600 kg', !!(await put(owner.db, deadlift, 0)).error && !!(await put(owner.db, deadlift, 1400)).error)

    // ---- removing it falls back on their sets ------------------------------------------------------
    await owner.db.from('client_maxes').delete().eq('client_id', client.id).eq('exercise_id', squat)
    const m2 = (await maxesOf(client.db)) as Record<string, number>
    ok('with his squat max removed, their logged 121 kg is back; the bench keeps his', m2[squat] === 121 && m2[bench] === lbToKg(185), m2)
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
