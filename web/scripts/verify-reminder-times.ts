// Reminder times the studio chooses (O20b) and the morning workout reminder (O20c),
// 20261107000004 — the claims as the cron's service role, the setting as the real roles.
//
// What must hold:
//   * only staff set the two hours; each is a whole hour, and the workout one may be "off";
//   * saving them never re-asks anyone to agree (the agreement does not quote them);
//   * a check-in is reminded from the studio's hour on its due day — 7 PM when none is chosen;
//   * workout reminders are off until an hour is chosen;
//   * on, today's workouts not yet started are claimed once, from the hour and for three hours
//     after it — never a finished, started, past or future one, or a client off the roster;
//   * the words, and the defaults the app shares with the SQL.
//
// The studio is the suite's own (rt-<stamp>), with a location whose zone puts "now" at noon
// (the zoneAt trick from verify-reminders), so the time of day is under test control. Swept by
// prefix at the start and in a finally; the last assertion compares everyone else with how the
// run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  DEFAULT_CHECK_IN_REMINDER_HOUR,
  WORKOUT_REMINDER_WINDOW_HOURS,
  hourText,
  readReminderTimes,
  workoutReminder,
} from '../src/lib/reminder-times'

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

const PREFIX = 'rt-'
const PASSWORD = 'devpassword123'

/** An Etc/GMT zone whose wall clock reads `localHour` right now. */
function zoneAt(localHour: number): string {
  const k = ((((localHour - new Date().getUTCHours()) % 24) + 24 + 12) % 24) - 12
  return k === 0 ? 'Etc/GMT' : `Etc/GMT${k > 0 ? '-' : '+'}${Math.abs(k)}`
}
const dayIn = (zone: string, offsetDays = 0) => {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const t = new Date(`${d}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() + offsetDays)
  return t.toISOString().slice(0, 10)
}

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    for (const table of ['notifications', 'workout_assignments', 'check_ins', 'tenant_members', 'locations'] as const) {
      await admin.from(table).delete().eq('tenant_id', t.id)
    }
    await admin.from('tenants').delete().eq('id', t.id)
  }
  const { data: people } = await admin.from('profiles').select('id, auth_user_id').or(`email.like.${PREFIX}%@untapped.dev,full_name.like.RT %`)
  for (const p of people ?? []) {
    if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id as string)
    await admin.from('profiles').delete().eq('id', p.id)
  }
}

async function dbState() {
  const count = async (table: string) => (await admin.from(table).select('id', { count: 'exact', head: true })).count ?? 0
  const out: Record<string, number> = {}
  for (const t of ['tenants', 'profiles', 'workout_assignments', 'check_ins', 'notifications', 'tenant_members']) out[t] = await count(t)
  return JSON.stringify(out)
}

async function run() {
  // ---- the words and the defaults (pure) ----------------------------------------------------
  ok('nothing chosen: check-ins at 7 PM, workouts off', JSON.stringify(readReminderTimes({})) === JSON.stringify({ checkInHour: 19, workoutHour: null }))
  ok('chosen hours are read', JSON.stringify(readReminderTimes({ check_in_reminder_hour: 18, workout_reminder_hour: 5 })) === JSON.stringify({ checkInHour: 18, workoutHour: 5 }))
  ok('midnight is an hour, not "off"', readReminderTimes({ workout_reminder_hour: 0 }).workoutHour === 0)
  ok('junk falls back', JSON.stringify(readReminderTimes({ check_in_reminder_hour: 31, workout_reminder_hour: 'early' })) === JSON.stringify({ checkInHour: 19, workoutHour: null }))
  ok('hours read as a clock: 5 AM, 7 PM, noon, midnight', hourText(5) === '5 AM' && hourText(19) === '7 PM' && hourText(12) === '12 PM (noon)' && hourText(0) === '12 AM (midnight)')
  const w = workoutReminder('Leg Day')
  ok('the reminder names the workout and nothing else', w.title === 'Your workout today' && w.body.startsWith('Leg Day.') && !/\d+\s*(lb|kg)|sets?\b/i.test(w.body))
  ok('a family member’s goes to the guardian, by name', workoutReminder('Leg Day', 'Sam').title === "Sam's workout today")
  const sql = readFileSync(join(__dirname, '..', 'supabase', 'migrations', '20261107000004_reminder_times.sql'), 'utf8')
  ok('the app’s 7 PM default is the SQL’s', DEFAULT_CHECK_IN_REMINDER_HOUR === 19 && /make_time\(coalesce\(_hour, 19\), 0, 0\)/.test(sql))
  ok('and so is the three-hour window', WORKOUT_REMINDER_WINDOW_HOURS === 3 && /_at \+ interval '3 hours'/.test(sql))

  await sweep()
  const before = await dbState()
  const stamp = Date.now()
  const NOON = zoneAt(12)
  const today = dayIn(NOON)

  try {
    const { data: t, error: tErr } = await admin.from('tenants').insert({ name: `RT ${stamp}`, slug: `${PREFIX}${stamp}`, policies: {} }).select('id').single()
    if (tErr || !t) throw new Error(`tenant: ${tErr?.message}`)
    const tenantId = t.id as string
    await admin.from('locations').insert({ tenant_id: tenantId, name: `RT ${stamp} studio`, slug: 'rt', timezone: NOON })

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
    const { data: gone } = await admin.from('profiles').insert({ full_name: `RT gone ${stamp}` }).select('id').single()
    const goneId = gone!.id as string
    await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: goneId, role: 'client', status: 'active' })

    const set = (check: number, workout: number | null, db = owner.db) =>
      db.rpc('set_reminder_times', { _tenant: tenantId, _check_in_hour: check, _workout_hour: workout })
    const policies = async () => (await admin.from('tenants').select('policies, waiver_version').eq('id', tenantId).single()).data!

    // ---- the setting ----------------------------------------------------------------------------
    await admin.from('tenants').update({ waiver_text: 'Cancel {{cancelWindow}} ahead, at {{business}}.' }).eq('id', tenantId)
    const versionBefore = (await policies()).waiver_version
    const saved = await set(11, null)
    const p1 = await policies()
    ok('the trainer sets the hours', !saved.error && p1.policies.check_in_reminder_hour === 11 && p1.policies.workout_reminder_hour === null)
    ok('and nobody is asked to agree again — the agreement does not quote them', p1.waiver_version === versionBefore)
    // …where a number it does quote would: proof the line above could have failed.
    await owner.db.rpc('set_tenant_policies', { _tenant: tenantId, _cancellation_window_hours: 12, _credit_validity_days: 90 })
    ok('(changing the cancellation window, which it quotes, does re-ask)', (await policies()).waiver_version > versionBefore)
    ok('a client cannot set them', !!(await set(5, 5, client.db)).error && (await policies()).policies.check_in_reminder_hour === 11)
    ok('nor can anyone signed out', !!(await set(5, 5, mk())).error)
    ok('an hour is 0 to 23', !!(await set(24, null)).error && !!(await set(19, -1)).error && !!(await set(19, 24)).error)

    // ---- check-ins follow his hour ------------------------------------------------------------------
    const { data: ci } = await admin.from('check_ins').insert({ tenant_id: tenantId, client_id: goneId, title: `RT check-in ${stamp}`, due_on: today }).select('id').single()
    const claimCheckIns = async () => ((await admin.rpc('claim_due_check_in_reminders', { _tenant: tenantId })).data ?? []) as { check_in_id: string }[]
    const unremind = () => admin.from('check_ins').update({ reminded_at: null }).eq('id', ci!.id)
    await set(13, null)
    ok('at noon, a check-in set for 1 PM is not reminded yet', (await claimCheckIns()).length === 0)
    await set(11, null)
    ok('one set for 11 AM is', (await claimCheckIns()).some((r) => r.check_in_id === ci!.id))
    await unremind()
    await admin.from('tenants').update({ policies: {} }).eq('id', tenantId)
    ok('with no hour chosen it waits for 7 PM, as before', (await claimCheckIns()).length === 0)

    // ---- workouts ---------------------------------------------------------------------------------
    const assign = async (who: string, title: string, scheduled_on: string, status = 'assigned') => {
      const { data, error } = await admin
        .from('workout_assignments')
        .insert({ tenant_id: tenantId, client_id: who, title: `RT ${title} ${stamp}`, scheduled_on, status })
        .select('id')
        .single()
      if (error || !data) throw new Error(`assign ${title}: ${error?.message}`)
      return data.id as string
    }
    const due = await assign(client.id, 'today', today)
    await assign(client.id, 'done', today, 'completed')
    await assign(client.id, 'started', today, 'in_progress')
    await assign(client.id, 'tomorrow', dayIn(NOON, 1))
    await assign(client.id, 'yesterday', dayIn(NOON, -1))
    await assign(goneId, 'left', today)
    await admin.from('tenant_members').delete().eq('tenant_id', tenantId).eq('user_id', goneId)

    const claimWorkouts = async () => ((await admin.rpc('claim_due_workout_reminders', { _tenant: tenantId })).data ?? []) as { assignment_id: string; title: string }[]
    const reset = () => admin.from('workout_assignments').update({ reminded_at: null }).eq('tenant_id', tenantId)

    await set(19, null)
    ok('workout reminders are off until he picks an hour', (await claimWorkouts()).length === 0)
    await set(19, 11)
    const first = await claimWorkouts()
    ok('on at 11, at noon: today’s workout, not yet started', first.length === 1 && first[0].assignment_id === due)
    ok('— not a finished or started one, not tomorrow’s or yesterday’s, not a client who left', first.every((r) => r.assignment_id === due))
    ok('and once: the next run finds nothing', (await claimWorkouts()).length === 0)
    await reset()
    await set(19, 13)
    ok('set for 1 PM, nothing at noon', (await claimWorkouts()).length === 0)
    await set(19, 10)
    ok('set for 10 AM, still sent at noon — inside three hours', (await claimWorkouts()).length === 1)
    await reset()
    await set(19, 8)
    ok('set for 8 AM, skipped at noon — a morning reminder is not sent four hours late', (await claimWorkouts()).length === 0)
    ok('the claim is the cron’s alone', !!(await owner.db.rpc('claim_due_workout_reminders', { _tenant: tenantId })).error)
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
