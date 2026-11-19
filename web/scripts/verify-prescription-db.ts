// A workout row's tempo, % of max and target RPE (O9 step 1, 20261119000001) — in the database,
// as the real roles. (That every copy carries them is verify:template-copy's ROW_FIELDS.)
//
// What must hold:
//   * the stored forms are held by the database, not just the form: "3-1-X-0", half points, ranges;
//   * a program's numbers reach the client: program day → assign_program → their own copy;
//   * the client's estimated max is the best Epley estimate of their last 90 days' working sets —
//     not a warm-up, an unfinished set, a weight without reps, a failed rep, the workout on screen,
//     or anyone else's — and equals what the exercise chart's own Epley makes of the same sets;
//   * a client reads their own max and nobody else's; staff read their clients'; nobody signed out.
//
// The studio is the suite's own (rx-<stamp>), swept by prefix at the start and in a finally; the
// last assertion compares everyone else with how the run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { metricValue } from '../src/lib/exercise-stats'
import { getEstimatedMaxes } from '../src/lib/coaching-data'
import { prescriptionParts } from '../src/lib/prescription'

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

const PREFIX = 'rx-'
const PASSWORD = 'devpassword123'
const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    // logged_sets and template rows cascade from their assignment / template; exercises are
    // `on delete restrict` from both, so they go last.
    for (const table of ['workout_assignments', 'client_programs', 'program_workouts', 'workout_templates', 'programs', 'exercises', 'tenant_members'] as const) {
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
  for (const t of ['tenants', 'profiles', 'exercises', 'workout_templates', 'workout_template_items', 'workout_assignments', 'logged_sets', 'programs']) {
    out[t] = await count(t)
  }
  return JSON.stringify(out)
}

async function run() {
  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const { data: t, error: tErr } = await admin.from('tenants').insert({ name: `RX ${stamp}`, slug: `${PREFIX}${stamp}`, policies: {} }).select('id').single()
    if (tErr || !t) throw new Error(`tenant: ${tErr?.message}`)
    const tenantId = t.id as string

    const login = async (who: string, role: 'owner' | 'client') => {
      const email = `${PREFIX}${who}-${stamp}@untapped.dev`
      const { data: u, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
      if (error || !u.user) throw new Error(`createUser: ${error?.message}`)
      await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: u.user.id, role, status: 'active' })
      const db = mk()
      await db.auth.signInWithPassword({ email, password: PASSWORD })
      return { db, id: u.user.id }
    }
    const owner = await login('owner', 'owner')
    const client = await login('client', 'client')
    const other = await login('other', 'client')

    const exercise = async (name: string) =>
      (await admin.from('exercises').insert({ tenant_id: tenantId, name: `${name} ${stamp}`, category: 'Lower Body' }).select('id').single()).data!.id as string
    const squat = await exercise('RX Squat')
    const bench = await exercise('RX Bench')

    // ---- the stored forms are the database's rule --------------------------------------------
    const { data: tpl } = await admin.from('workout_templates').insert({ tenant_id: tenantId, name: `RX Strength ${stamp}` }).select('id').single()
    const templateId = tpl!.id as string
    const row = (extra: Record<string, unknown>) =>
      owner.db.from('workout_template_items').insert({ tenant_id: tenantId, template_id: templateId, exercise_id: squat, position: 9, sets: 3, ...extra }).select('id')
    const good = await row({ tempo: '3-1-X-0', intensity_pct: 72.5, rpe: 8.5 })
    ok('the trainer writes a row with all three', !good.error && good.data?.length === 1)
    ok('a tempo is stored with dashes and a capital X only', !!(await row({ tempo: '31X0' })).error && !!(await row({ tempo: '3-1-x-0' })).error && !!(await row({ tempo: '10-1-1-0' })).error)
    ok('intensity is above 0 and at most 100', !!(await row({ intensity_pct: 0 })).error && !!(await row({ intensity_pct: 100.5 })).error && !(await row({ intensity_pct: 100 })).error)
    ok('RPE is 1 to 10, in half points', !!(await row({ rpe: 8.3 })).error && !!(await row({ rpe: 11 })).error && !!(await row({ rpe: 0.5 })).error && !(await row({ rpe: 10 })).error)
    const asClient = await client.db.from('workout_template_items').update({ rpe: 6 }).eq('id', good.data![0].id).select('id')
    const still = await admin.from('workout_template_items').select('rpe').eq('id', good.data![0].id).single()
    ok('a client cannot change them', (asClient.data?.length ?? 0) === 0 && Number(still.data!.rpe) === 8.5)
    await admin.from('workout_template_items').delete().eq('template_id', templateId).neq('id', good.data![0].id)

    // ---- a program's numbers reach the client ---------------------------------------------------
    const { data: prog } = await admin.from('programs').insert({ tenant_id: tenantId, title: `RX Block ${stamp}`, kind: 'calendar', weeks: 1 }).select('id').single()
    const onDay = await owner.db.rpc('program_add_workout', { _program: prog!.id, _week: 1, _day: 1, _source: templateId })
    ok('the workout goes on a program day', !onDay.error)
    const enrol = await owner.db.rpc('assign_program', { _program: prog!.id, _client: client.id, _start: new Date().toISOString().slice(0, 10) })
    ok('and the client is put on the program', !enrol.error)
    const { data: theirs } = await admin
      .from('workout_assignments')
      .select('template_id, workout_templates(workout_template_items(tempo, intensity_pct, rpe))')
      .eq('client_program_id', enrol.data as string)
      .single()
    const theirRow = (theirs?.workout_templates as unknown as { workout_template_items: { tempo: string; intensity_pct: number; rpe: number }[] })?.workout_template_items?.[0]
    ok(
      'their own copy carries 72.5% · RPE 8.5 · 3-1-X-0',
      theirs?.template_id !== templateId && theirRow?.tempo === '3-1-X-0' && Number(theirRow?.intensity_pct) === 72.5 && Number(theirRow?.rpe) === 8.5,
    )

    // ---- the estimated max --------------------------------------------------------------------------
    // Workouts for the client (and one for another client), then sets on them, written as the
    // service role so performed_at can be put in the past.
    const assignment = async (who: string, title: string) =>
      (await admin.from('workout_assignments').insert({ tenant_id: tenantId, client_id: who, template_id: templateId, title: `${title} ${stamp}` }).select('id').single()).data!.id as string
    const old = await assignment(client.id, 'RX spring')
    const recent = await assignment(client.id, 'RX recent')
    const today = await assignment(client.id, 'RX today')
    const theirsToo = await assignment(other.id, 'RX other')

    let n = 0
    const set = (assignmentId: string, exerciseId: string, reps: number | null, kg: number, daysAgo: number, extra: Record<string, unknown> = {}) => ({
      tenant_id: tenantId,
      assignment_id: assignmentId,
      exercise_id: exerciseId,
      client_set_id: `rx-${++n}`,
      set_number: n,
      reps,
      weight_kg: kg,
      performed_at: ago(daysAgo),
      // Spelled out: a bulk insert whose rows differ in keys sends null, not the default, for
      // the ones a row leaves out.
      completed: true,
      set_type: 'working',
      ...extra,
    })
    const counted = [
      set(recent, squat, 5, 100, 20), // 116.67
      set(recent, squat, 3, 110, 20), // 121.00 — the best
      set(recent, squat, 1, 118, 20), // 118.00
    ]
    const ignored = [
      set(old, squat, 1, 200, 100), // outside the 90 days
      set(recent, squat, 1, 150, 20, { set_type: 'warmup' }),
      set(recent, squat, 1, 140, 20, { completed: false }),
      set(recent, squat, 0, 145, 20), // a failed rep
      set(recent, squat, null, 144, 20), // a weight without reps
      set(theirsToo, squat, 1, 300, 5), // someone else's
      set(old, bench, 5, 80, 120), // bench: only from the spring
    ]
    const current = set(today, squat, 1, 130, 0)
    const { error: setsErr } = await admin.from('logged_sets').insert([...counted, ...ignored, current])
    if (setsErr) throw new Error(`sets: ${setsErr.message}`)

    const maxes = (db: ReturnType<typeof mk>, who: string, exclude: string | null = today) =>
      db.rpc('estimated_maxes', { _tenant: tenantId, _client: who, _exercises: [squat, bench], _exclude_assignment: exclude })
    const asTheClient = await maxes(client.db, client.id)
    const squatMax = Number((asTheClient.data as { exercise_id: string; max_kg: number }[] | null)?.find((r) => r.exercise_id === squat)?.max_kg)
    ok('the client’s squat max is their best recent set’s estimate: 3 × 110 kg → 121 kg', !asTheClient.error && squatMax === 121)
    const chart = metricValue(counted.map((s) => ({ reps: s.reps, weightKg: s.weight_kg })), 'one_rep_max')
    ok('…which is what the exercise chart’s Epley makes of the same sets', chart != null && Math.abs(chart - squatMax) < 0.01)
    ok('a lift not done in 90 days has no max', !(asTheClient.data as { exercise_id: string }[]).some((r) => r.exercise_id === bench))
    const withToday = await maxes(client.db, client.id, null)
    ok(
      'the workout on screen is left out (with it, today’s 130 kg single would count)',
      Number((withToday.data as { exercise_id: string; max_kg: number }[]).find((r) => r.exercise_id === squat)?.max_kg) === 130,
    )
    const peek = await maxes(client.db, other.id)
    ok('a client cannot read another client’s max', !peek.error && (peek.data as unknown[]).length === 0)
    const asOwner = await maxes(owner.db, client.id)
    ok('the trainer reads the client’s', Number((asOwner.data as { exercise_id: string; max_kg: number }[]).find((r) => r.exercise_id === squat)?.max_kg) === 121)
    ok('nobody signed out can ask', !!(await maxes(mk(), client.id)).error)

    // The loader the player page calls, as the client, and the words it leads to.
    const loaded = await getEstimatedMaxes(client.db as never, { tenantId, clientId: client.id, exerciseIds: [squat, bench], excludeAssignmentId: today })
    ok('the page’s loader returns it in kg, by exercise', loaded[squat] === 121 && !(bench in loaded))
    ok(
      'and 72.5% of it reads "72.5% of max ≈ 195 lb" (192.5 → 195)',
      prescriptionParts({ intensityPct: 72.5, rpe: 8.5, tempo: '3-1-X-0' }, loaded[squat])[0] === '72.5% of max ≈ 195 lb',
    )
    ok('asking for nothing asks the database nothing', JSON.stringify(await getEstimatedMaxes(client.db as never, { tenantId, clientId: client.id, exerciseIds: [], excludeAssignmentId: today })) === '{}')
  } finally {
    await sweep()
  }
  ok('everyone else is as the run found them', (await dbState()) === before)

  console.log(`\n${pass} passed, ${fail} failed`)
  if (fail > 0) process.exit(1)
}

run().catch(async (e) => {
  console.error(e)
  await sweep()
  process.exit(1)
})
