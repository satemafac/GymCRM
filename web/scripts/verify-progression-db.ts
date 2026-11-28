// Programs that progress themselves (O9, 20261126000002) — in the database, as the real roles.
//
// What must hold:
//   * Apply writes weeks 2–N as copies of week 1 and gives every row of every week its numbers:
//     the engine's primary cell for a main lift, its accessory cell for an accessory row;
//   * daily undulating gives each training day its own numbers;
//   * weeks 2–N are REPLACED (a second Apply does not double them); week 1's exercises are kept;
//   * clients already on the program keep their own copies untouched;
//   * only staff of the program's studio may apply; a plan longer than the program, an empty plan,
//     or no week 1 is refused; a plan with an impossible number changes NOTHING (one transaction);
//   * every copy carries the tier;
//   * a fixed load gives way to the % of max: a weight that is a number is cleared in every week,
//     one that is a word (a band, bodyweight) is kept.
//
// The studio is the suite's own (pg-<stamp>), swept by prefix at the start and in a finally; the
// last assertion compares everyone else with how the run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { accessoryOf, buildPlan, planDays, planWeeks } from '../src/lib/periodization'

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
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : `   got: ${JSON.stringify(got)}`}`)
}

const PREFIX = 'pg-'
const PASSWORD = 'devpassword123'

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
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
  for (const t of ['tenants', 'profiles', 'programs', 'program_workouts', 'workout_templates', 'workout_template_items', 'workout_assignments']) out[t] = await count(t)
  return JSON.stringify(out)
}

type Item = { exercise_id: string; sets: number; reps: string; weight: string | null; intensity_pct: number | null; rpe: number | null; rest_seconds: number | null; tempo: string | null; tier: string }

async function run() {
  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const studio = async (tag: string) => (await admin.from('tenants').insert({ name: `PG ${tag} ${stamp}`, slug: `${PREFIX}${tag}-${stamp}`, policies: {} }).select('id').single()).data!.id as string
    const tenantId = await studio('main')
    const rivalId = await studio('rival')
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
    const rival = await login('rival', 'owner', rivalId)

    const ex = async (name: string) => (await admin.from('exercises').insert({ tenant_id: tenantId, name: `${name} ${stamp}`, category: 'Lower Body' }).select('id').single()).data!.id as string
    const squat = await ex('PG Squat')
    const curl = await ex('PG Curl')

    // A library workout: a main lift and an accessory.
    const { data: lib } = await admin.from('workout_templates').insert({ tenant_id: tenantId, name: `PG Day ${stamp}` }).select('id').single()
    await admin.from('workout_template_items').insert([
      { tenant_id: tenantId, template_id: lib!.id, exercise_id: squat, position: 0, sets: 3, reps: '5', weight: '225 lb', tier: 'primary' },
      { tenant_id: tenantId, template_id: lib!.id, exercise_id: curl, position: 1, sets: 2, reps: '12', weight: 'red band', tier: 'accessory' },
    ])
    const program = async (weeks: number) => (await admin.from('programs').insert({ tenant_id: tenantId, title: `PG ${weeks}wk ${stamp}`, kind: 'calendar', weeks }).select('id').single()).data!.id as string
    const prog = await program(6)
    for (const day of [1, 3]) {
      const r = await owner.db.rpc('program_add_workout', { _program: prog, _week: 1, _day: day, _source: lib!.id })
      if (r.error) throw new Error(`program_add_workout: ${r.error.message}`)
    }
    // Something already in week 3, to be replaced.
    await owner.db.rpc('program_add_workout', { _program: prog, _week: 3, _day: 2, _source: lib!.id, _name: 'Old week 3' })

    // A client put on it BEFORE the progression: their copies must not move.
    const enrol = await owner.db.rpc('assign_program', { _program: prog, _client: client.id, _start: new Date().toISOString().slice(0, 10) })
    if (enrol.error) throw new Error(`assign_program: ${enrol.error.message}`)
    const clientItems = async () => {
      const { data } = await admin.from('workout_assignments').select('template_id').eq('client_program_id', enrol.data as string)
      const ids = (data ?? []).map((r) => r.template_id as string)
      const { data: items } = await admin.from('workout_template_items').select('sets, reps, intensity_pct').in('template_id', ids)
      return JSON.stringify((items ?? []).map((i) => [i.sets, i.reps, i.intensity_pct]).sort())
    }
    const clientBefore = await clientItems()

    const weekItems = async (week: number, day: number) => {
      const { data: pw } = await admin.from('program_workouts').select('template_id').eq('program_id', prog).eq('week', week).eq('day', day)
      const { data } = await admin.from('workout_template_items').select('exercise_id, sets, reps, weight, intensity_pct, rpe, rest_seconds, tempo, tier')
        .in('template_id', (pw ?? []).map((r) => r.template_id as string))
      return (data ?? []) as Item[]
    }
    const later = async () => (await admin.from('program_workouts').select('week, day').eq('program_id', prog).gte('week', 2)).data ?? []

    // ---- linear, 6 weeks --------------------------------------------------------------------------------
    const linear = buildPlan('linear', 6, 2)
    const applied = await owner.db.rpc('apply_progression', { _program: prog, _plan: linear })
    ok('the trainer applies linear to a 6-week program', !applied.error && applied.data === 10, applied.error?.message ?? applied.data)
    const lw = await later()
    ok('weeks 2–6 hold week 1’s two workouts, on its days', lw.length === 10 && lw.every((r) => r.day === 1 || r.day === 3), lw)
    ok('the old week-3 workout is gone', !lw.some((r) => r.week === 3 && r.day === 2))
    const expect = planWeeks('linear', 6)
    let allRight = true
    let firstBad: unknown = null
    for (let w = 1; w <= 6; w++) {
      for (const day of [1, 3]) {
        for (const it of await weekItems(w, day)) {
          const rx = it.tier === 'accessory' ? accessoryOf(expect[w - 1]) : expect[w - 1]
          const right = it.sets === rx.sets && it.reps === rx.reps && Number(it.intensity_pct) === rx.intensityPct && Number(it.rpe) === rx.rpe
            && it.rest_seconds === rx.restSeconds && it.tempo === rx.tempo
          if (!right && allRight) firstBad = { w, day, it, rx }
          allRight &&= right
        }
      }
    }
    ok('every row of every week has its week’s numbers — main lifts the table, accessories lighter with more reps', allRight, firstBad)
    const w5 = await weekItems(5, 1)
    ok('week 5 squat 4 × 3 @ 90%, curl 4 × 6 @ 79% (12.5% lighter, 3 more reps)',
      w5.some((i) => i.exercise_id === squat && i.sets === 4 && i.reps === '3' && Number(i.intensity_pct) === 90)
      && w5.some((i) => i.exercise_id === curl && i.reps === '6' && Number(i.intensity_pct) === 79), w5)
    ok('week 1 keeps its exercises; only the numbers changed', (await weekItems(1, 1)).map((i) => i.exercise_id).sort().join() === [squat, curl].sort().join())
    const loads: Item[] = []
    for (let w = 1; w <= 6; w++) for (const day of [1, 3]) loads.push(...(await weekItems(w, day)))
    ok('a typed load gives way to the % of max in every week, week 1 too (225 lb → none); a word is kept (red band)',
      loads.length === 24 && loads.every((i) => (i.exercise_id === squat ? i.weight === null : i.weight === 'red band')),
      loads.map((i) => i.weight))
    ok('the tier is carried into every copy', (await weekItems(6, 3)).filter((i) => i.tier === 'accessory').length === 1)
    ok('a client already on the program keeps their own copies untouched', (await clientItems()) === clientBefore)

    // ---- daily undulating: per day; and a second Apply replaces, it doesn't double -------------------------
    const dup = await owner.db.rpc('apply_progression', { _program: prog, _plan: buildPlan('dup', 6, 2) })
    ok('applying again replaces weeks 2–6 rather than adding to them', !dup.error && (await later()).length === 10, dup.error?.message)
    const days = planDays(6, 2)
    const d1 = (await weekItems(2, 1)).find((i) => i.exercise_id === squat)
    const d3 = (await weekItems(2, 3)).find((i) => i.exercise_id === squat)
    ok('daily undulating: day 1 is the hypertrophy day, day 3 the power day, each with its own numbers',
      d1?.reps === days[1][0].reps && Number(d1?.intensity_pct) === days[1][0].intensityPct
      && d3?.sets === days[1][1].sets && Number(d3?.intensity_pct) === days[1][1].intensityPct && d3?.tempo === '1-0-X-0', { d1, d3 })

    // ---- who may, and what is refused ------------------------------------------------------------------------
    ok('a client cannot apply one', !!(await client.db.rpc('apply_progression', { _program: prog, _plan: linear })).error)
    ok('nor another studio’s trainer', !!(await rival.db.rpc('apply_progression', { _program: prog, _plan: linear })).error)
    ok('nor anyone signed out', !!(await mk().rpc('apply_progression', { _program: prog, _plan: linear })).error)
    const longer = await owner.db.rpc('apply_progression', { _program: prog, _plan: buildPlan('linear', 8, 2) })
    ok('a plan longer than the program is refused', /longer than the programme/.test(longer.error?.message ?? ''), longer.error?.message)
    ok('an empty plan is refused', /empty/.test((await owner.db.rpc('apply_progression', { _program: prog, _plan: [] })).error?.message ?? ''))
    const empty = await program(4)
    ok('a program with no week 1 is refused', /week 1/.test((await owner.db.rpc('apply_progression', { _program: empty, _plan: buildPlan('linear', 4, 1) })).error?.message ?? ''))

    const snapshot = JSON.stringify(await later()) + JSON.stringify(await weekItems(4, 1))
    const broken = buildPlan('linear', 6, 2).map((c) => (c.week === 6 ? { ...c, primary: { ...c.primary, intensityPct: 120 } } : c))
    const bad = await owner.db.rpc('apply_progression', { _program: prog, _plan: broken })
    ok('a plan with an impossible number (120% of max) is refused…', !!bad.error, bad.error?.message)
    ok('…and changes nothing at all: one transaction', JSON.stringify(await later()) + JSON.stringify(await weekItems(4, 1)) === snapshot)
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
