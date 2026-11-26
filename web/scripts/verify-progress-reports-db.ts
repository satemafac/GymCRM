// Progress reports for online clients (O31, 20261126000001) — in the database, as the real roles.
//
// What must hold:
//   * the report's numbers are the client's own working sets in the period: the top weight and the
//     best estimated max per month for the six lifts they trained most — never a warm-up, an
//     unfinished set, a set outside the period, or another client's;
//   * consistency is workouts completed in the period of those scheduled in it;
//   * measurements are their check-in NUMBERS in the period, first and latest per question;
//   * the client reads their own report and nobody else's; staff send one only about their own
//     roster; a client cannot send one; nobody signed out reads anything;
//   * "due": trained in the last 45 days and nothing sent in 90 (or never, and training for 90) —
//     never an in-person client, never a lapsed one; staff-only;
//   * the notice reaches the client's bell with the link, and not the trainer's.
//
// The studio is the suite's own (pr-<stamp>, an Eastern location), swept by prefix at the start
// and in a finally; the last assertion compares everyone else with how the run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { lbToKg } from '../src/lib/units'
import { liftSummary, measureText, readReportData } from '../src/lib/progress-report'

config({ path: '.env.local' })
delete process.env.RESEND_API_KEY
delete process.env.VAPID_PRIVATE_KEY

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

const PREFIX = 'pr-'
const PASSWORD = 'devpassword123'
const ZONE = 'America/New_York'
const today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const shiftDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
// The 10th of the month `back` months ago, and that month's first day.
const monthDay = (back: number, day = 10) => {
  const [y, m] = today.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 - back, day)).toISOString().slice(0, 10)
}
// Noon in New York on a studio date, as a timestamp.
const noon = (date: string) => `${date}T17:00:00Z`

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    for (const table of ['notifications', 'progress_reports', 'check_in_answers', 'check_ins', 'workout_assignments', 'exercises', 'tenant_members', 'locations'] as const) {
      await admin.from(table).delete().eq('tenant_id', t.id)
    }
    await admin.from('tenants').delete().eq('id', t.id)
  }
  const { data: people } = await admin.from('profiles').select('id, auth_user_id').or(`email.like.${PREFIX}%@untapped.dev,full_name.like.PR %`)
  for (const p of people ?? []) {
    if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id as string)
    await admin.from('profiles').delete().eq('id', p.id)
  }
}

async function dbState() {
  const count = async (table: string) => (await admin.from(table).select('id', { count: 'exact', head: true })).count ?? 0
  const out: Record<string, number> = {}
  for (const t of ['tenants', 'profiles', 'progress_reports', 'logged_sets', 'workout_assignments', 'check_ins', 'notifications', 'exercises']) out[t] = await count(t)
  return JSON.stringify(out)
}

async function run() {
  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const studio = async (tag: string) => {
      const { data: t, error } = await admin.from('tenants').insert({ name: `PR ${tag} ${stamp}`, slug: `${PREFIX}${tag}-${stamp}`, policies: {} }).select('id').single()
      if (error || !t) throw new Error(`tenant: ${error?.message}`)
      await admin.from('locations').insert({ tenant_id: t.id, name: `PR ${tag}`, slug: `pr-${tag}`, timezone: ZONE })
      return t.id as string
    }
    const tenantId = await studio('main')
    const rivalId = await studio('rival')

    const login = async (who: string, role: 'owner' | 'client', type: string | null = null, tenant = tenantId) => {
      const email = `${PREFIX}${who}-${stamp}@untapped.dev`
      const { data: u, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
      if (error || !u.user) throw new Error(`createUser: ${error?.message}`)
      await admin.from('profiles').update({ full_name: `PR ${who}`, client_type: type }).eq('id', u.user.id)
      await admin.from('tenant_members').insert({ tenant_id: tenant, user_id: u.user.id, role, status: 'active' })
      const db = mk()
      await db.auth.signInWithPassword({ email, password: PASSWORD })
      return { db, id: u.user.id }
    }
    const owner = await login('owner', 'owner')
    const ana = await login('ana', 'client', 'virtual')
    const ben = await login('ben', 'client', 'virtual')
    const rivalClient = await login('rival', 'client', 'virtual', rivalId)

    const exercise = async (name: string) =>
      (await admin.from('exercises').insert({ tenant_id: tenantId, name: `${name} ${stamp}`, category: 'Upper Body' }).select('id').single()).data!.id as string
    const bench = await exercise('PR Bench')
    const squat = await exercise('PR Squat')
    const others = [await exercise('PR Row'), await exercise('PR Press'), await exercise('PR Curl'), await exercise('PR Lunge'), await exercise('PR Rare')]

    // One finished workout on a studio date, with its sets, for a client.
    let n = 0
    const workout = async (client: string, date: string, sets: { ex: string; reps: number | null; lb: number; warmup?: boolean; done?: boolean }[], tenant = tenantId) => {
      const { data: a, error } = await admin.from('workout_assignments').insert({
        tenant_id: tenant, client_id: client, title: `PR w ${stamp}`, scheduled_on: date, status: 'completed', completed_at: noon(date),
      }).select('id').single()
      if (error || !a) throw new Error(`assignment: ${error?.message}`)
      const rows = sets.map((s) => ({
        tenant_id: tenant, assignment_id: a.id, exercise_id: s.ex, client_set_id: `pr-${++n}`, set_number: n, reps: s.reps,
        weight_kg: lbToKg(s.lb), performed_at: noon(date), completed: s.done ?? true, set_type: s.warmup ? 'warmup' : 'working',
      }))
      if (rows.length) {
        const { error: e } = await admin.from('logged_sets').insert(rows)
        if (e) throw new Error(`sets: ${e.message}`)
      }
      return a.id as string
    }

    // ---- Ana's last three months: bench 135 → 155 → 200, squat in two of them -------------------
    const m2 = monthDay(2), m1 = monthDay(1), m0 = today
    await workout(ana.id, m2, [{ ex: bench, reps: 5, lb: 135 }, { ex: bench, reps: 5, lb: 130 }, { ex: bench, reps: 1, lb: 300, warmup: true }, { ex: squat, reps: 5, lb: 185 }])
    await workout(ana.id, m1, [{ ex: bench, reps: 3, lb: 155 }, { ex: bench, reps: 1, lb: 400, done: false }, { ex: squat, reps: 5, lb: 205 }])
    await workout(ana.id, m0, [{ ex: bench, reps: 2, lb: 200 }, { ex: bench, reps: null, lb: 500 }])
    // Other lifts, trained less (one workout each, two for most) — and one trained once, the 7th.
    for (const [i, ex] of others.entries()) {
      await workout(ana.id, m1, [{ ex, reps: 8, lb: 50 + i }])
      if (i < 4) await workout(ana.id, m0, [{ ex, reps: 8, lb: 55 + i }])
    }
    // Outside the period (5 months back), and someone else's heavy bench in it.
    await workout(ana.id, monthDay(5), [{ ex: bench, reps: 1, lb: 315 }])
    await workout(ben.id, m0, [{ ex: bench, reps: 1, lb: 365 }])
    // Scheduled in the period and not done.
    await admin.from('workout_assignments').insert({ tenant_id: tenantId, client_id: ana.id, title: `PR missed ${stamp}`, scheduled_on: m1, status: 'assigned' })

    // Check-ins: weight twice in the period, waist once, a text answer, and an older weight.
    const checkIn = async (date: string, answers: { prompt: string; type: string; num?: number; text?: string }[]) => {
      const { data: c } = await admin.from('check_ins').insert({
        tenant_id: tenantId, client_id: ana.id, title: `PR check ${stamp}`, due_on: date, status: 'submitted', submitted_at: noon(date),
      }).select('id').single()
      await admin.from('check_in_answers').insert(answers.map((a, i) => ({
        tenant_id: tenantId, check_in_id: c!.id, prompt: a.prompt, type: a.type, position: i, number_value: a.num ?? null, text_value: a.text ?? null,
      })))
    }
    await checkIn(monthDay(5), [{ prompt: 'Body weight (lb)', type: 'number', num: 200 }])
    await checkIn(m2, [{ prompt: 'Body weight (lb)', type: 'number', num: 186 }, { prompt: 'How was the week?', type: 'text', text: 'Good' }])
    await checkIn(m0, [{ prompt: 'Body weight (lb)', type: 'number', num: 182.6 }, { prompt: 'Waist (in)', type: 'number', num: 34 }])

    // ---- the numbers, as the client ---------------------------------------------------------------
    const from = monthDay(2, 1)
    const data = async (db = ana.db, client = ana.id, tenant = tenantId) => db.rpc('progress_report_data', { _tenant: tenant, _client: client, _from: from, _to: today })
    const mine = await data()
    ok('the client reads their own report', !mine.error, mine.error?.message)
    const r = readReportData(mine.data)
    const b = r.lifts.find((l) => l.name === `PR Bench ${stamp}`)
    const bs = b && liftSummary(b)
    ok('bench: 135 → 155 → 200, month by month', bs?.climb.replace(/^\w+ /, '').endsWith('200') === true && bs?.startLb === 135 && bs?.endLb === 200
      && b!.months.map((m) => Math.round(Number(m.bestKg) * 2.2046226218)).join(',') === '135,155,200', b?.months)
    ok('not the 300 lb warm-up, the 400 lb unfinished set, the 500 lb set with no reps, or the 315 before the period', bs?.startLb === 135 && bs?.endLb === 200)
    ok('not Ben’s 365 either', !r.lifts.some((l) => l.months.some((m) => Math.round(Number(m.bestKg) * 2.2046226218) >= 300)))
    ok('"+65 lb (+48%)"', bs?.change === '+65 lb (+48%)', bs?.change)
    const best5 = Math.round(lbToKg(135) * (1 + 5 / 30) * 100) / 100
    ok('the estimated max is Epley on the best set of the month (5 × 135)', Math.abs(b!.months[0].e1rmKg - best5) < 0.02, [b!.months[0].e1rmKg, best5])
    ok('six lifts, most trained first — the one trained once is left out',
      r.lifts.length === 6 && r.lifts[0].name === `PR Bench ${stamp}` && !r.lifts.some((l) => l.name === `PR Rare ${stamp}`), r.lifts.map((l) => [l.name, l.sessions]))
    ok('squat trained in two months shows those two', r.lifts.find((l) => l.name === `PR Squat ${stamp}`)?.months.length === 2)
    // Workouts in the period: 3 + 5 + 4 finished, plus the missed one scheduled.
    ok('consistency: 12 finished of 13 scheduled', r.workouts.completed === 12 && r.workouts.scheduled === 13, r.workouts)
    const w = r.measures.find((m) => m.prompt === 'Body weight (lb)')
    ok('weight, first and latest in the period: "186 → 182.6 (−3.4)"', !!w && measureText(w) === '186 → 182.6 (−3.4)', w)
    ok('waist, answered once: "34"', measureText(r.measures.find((m) => m.prompt === 'Waist (in)')!) === '34')
    ok('a text answer is not a measurement', !r.measures.some((m) => m.prompt === 'How was the week?') && r.measures.length === 2)
    const asOwner = readReportData((await data(owner.db)).data)
    ok('the trainer reads the same report', JSON.stringify(asOwner) === JSON.stringify(r))
    const peek = readReportData((await data(ben.db)).data)
    ok('another client reads nothing of hers', peek.lifts.length === 0 && peek.measures.length === 0 && peek.workouts.completed === 0, peek)
    ok('nobody signed out reads it', !!(await data(mk())).error)

    // ---- sending -------------------------------------------------------------------------------------
    const send = (db = owner.db, client = ana.id, tenant = tenantId) =>
      db.from('progress_reports').insert({ tenant_id: tenant, client_id: client, period_from: from, period_to: today, note: 'Great block.' }).select('id').single()
    const sent = await send()
    ok('the trainer sends one', !sent.error && !!sent.data, sent.error?.message)
    ok('a client cannot', !!(await send(ana.db)).error)
    ok('nor about a client on another studio’s roster', !!(await send(owner.db, rivalClient.id)).error)
    const theirs = await ana.db.from('progress_reports').select('id, note').eq('id', sent.data!.id)
    ok('the client sees it, with the note', theirs.data?.length === 1 && theirs.data[0].note === 'Great block.')
    ok('another client does not', ((await ben.db.from('progress_reports').select('id').eq('id', sent.data!.id)).data ?? []).length === 0)

    const { notifyProgressReport } = await import('../src/lib/notifications')
    const notice = await notifyProgressReport({ tenantId, clientId: ana.id, reportId: sent.data!.id, periodText: 'test period' })
    const { data: bell } = await ana.db.from('notifications').select('type, title, link').eq('tenant_id', tenantId)
    ok('the notice reaches the client, linking to the report', !notice.error && (bell ?? []).length === 1 && bell![0].type === 'progress_report'
      && bell![0].title === 'Your progress report' && bell![0].link === `/dashboard/progress/${sent.data!.id}`, { notice, bell })
    ok('and not the trainer', ((await owner.db.from('notifications').select('id').eq('tenant_id', tenantId)).data ?? []).length === 0)

    // ---- who is due ------------------------------------------------------------------------------------
    const due1 = await login('due-never', 'client', 'virtual')
    const notDueRecent = await login('recent', 'client', 'hybrid')
    const lapsed = await login('lapsed', 'client', 'virtual')
    const inPerson = await login('inperson', 'client', 'in_person')
    const due5 = await login('due-old', 'client', null)
    for (const c of [due1, notDueRecent, inPerson, due5]) {
      await workout(c.id, shiftDays(today, -120), [{ ex: bench, reps: 5, lb: 100 }])
      await workout(c.id, shiftDays(today, -10), [{ ex: bench, reps: 5, lb: 110 }])
    }
    await workout(lapsed.id, shiftDays(today, -120), [{ ex: bench, reps: 5, lb: 100 }])
    const backdate = async (client: string, days: number) => {
      const { data: rep } = await send(owner.db, client)
      await admin.from('progress_reports').update({ sent_at: noon(shiftDays(today, -days)) }).eq('id', rep!.id)
    }
    await backdate(notDueRecent.id, 30)
    await backdate(due5.id, 100)
    const { data: dueRows, error: dueErr } = await owner.db.rpc('progress_reports_due', { _tenant: tenantId, _today: today })
    const due = new Map(((dueRows ?? []) as { client_id: string; last_sent_on: string | null }[]).map((x) => [x.client_id, x]))
    ok('the trainer reads who is due', !dueErr, dueErr?.message)
    ok('never sent, training for 90+ days: due', due.has(due1.id) && due.get(due1.id)?.last_sent_on === null)
    ok('last sent 100 days ago: due, with the date', due.get(due5.id)?.last_sent_on === shiftDays(today, -100), due.get(due5.id))
    ok('sent 30 days ago: not yet', !due.has(notDueRecent.id))
    ok('hasn’t trained in 45 days: not nagged about', !due.has(lapsed.id))
    ok('an in-person client: the spreadsheet’s, not the app’s', !due.has(inPerson.id))
    ok('Ana, training under 90 days: not yet', !due.has(ana.id))
    ok('exactly those two', due.size === 2, [...due.keys()])
    const asClient = await ana.db.rpc('progress_reports_due', { _tenant: tenantId, _today: today })
    ok('a client gets nothing from it', !asClient.error && (asClient.data as unknown[]).length === 0)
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
