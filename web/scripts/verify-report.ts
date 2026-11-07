// The Business page's revenue and sessions report (lib/report-data.ts, 20261107000002), driven
// through the real getReport as the real roles.
//
// What must hold:
//   * it counts every booking and order, past PostgREST's 1000-row cap (max_rows) — a read that
//     counted the rows it got back would be short, without an error;
//   * the months are the studio's: a session at 10 PM Eastern on the 30th belongs to that month,
//     though UTC has moved on, and on a month's last evening the report is still that month;
//   * the rules are the app's: paid orders only; delivered = completed; no-shows apart; past
//     sessions still "confirmed" counted as unmarked, never as delivered; future ones not at all;
//   * staff only: a client of the workspace and a trainer of another get nothing back, and
//     nobody signed out can call it.
//
// The workspace, its trainer and its client are the suite's own (rpt-<stamp>), swept by prefix
// at the start and in a finally; the last assertion compares everyone else with how the run
// found them.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { getReport, type ReportSummary } from '../src/lib/report-data'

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

const PREFIX = 'rpt-'
const PASSWORD = 'devpassword123'
// Noon Eastern on Sunday 15 November 2026: the window is June to November.
const NOW = '2026-11-15T17:00:00.000Z'

// getReport is typed for the server client; the browser-style client is the same API.
type Db = Parameters<typeof getReport>[0]
const report = (db: SupabaseClient, tenantId: string, nowIso = NOW) => getReport(db as unknown as Db, tenantId, nowIso)

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    for (const table of ['bookings', 'orders', 'credit_balances', 'tenant_members'] as const) {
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
    bookings: await count('bookings'),
    orders: await count('orders'),
    members: await count('tenant_members'),
  })
}

async function login(email: string, tenantId: string, role: 'owner' | 'client') {
  const { data: u, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
  if (error || !u.user) throw new Error(`createUser ${email}: ${error?.message}`)
  await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: u.user.id, role, status: 'active' })
  const db = mk()
  await db.auth.signInWithPassword({ email, password: PASSWORD })
  return { db, id: u.user.id }
}

async function run() {
  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const { data: t, error: tErr } = await admin.from('tenants').insert({ name: `RPT ${stamp}`, slug: `${PREFIX}${stamp}` }).select('id').single()
    if (tErr || !t) throw new Error(`tenant: ${tErr?.message}`)
    const tenantId = t.id as string
    const trainer = await login(`${PREFIX}trainer-${stamp}@untapped.dev`, tenantId, 'owner')
    const client = await login(`${PREFIX}client-${stamp}@untapped.dev`, tenantId, 'client')

    // ---- the bookings ---------------------------------------------------------------------
    const at = (iso: string, minutes = 60) => ({ starts_at: iso, ends_at: new Date(Date.parse(iso) + minutes * 60_000).toISOString() })
    const booking = (iso: string, status: string) => ({ tenant_id: tenantId, client_id: client.id, status, ...at(iso) })
    const rows: Record<string, unknown>[] = []
    // August: 1,100 completed sessions — over the cap on their own.
    for (let i = 0; i < 1100; i++) {
      rows.push({ tenant_id: tenantId, client_id: client.id, status: 'completed', ...at(new Date(Date.parse('2026-08-01T12:00:00Z') + i * 30 * 60_000).toISOString(), 30) })
    }
    rows.push(
      // September: 5 completed, 7 no-shows, 3 cancelled (not counted)…
      ...Array.from({ length: 5 }, (_, i) => booking(`2026-09-0${i + 1}T14:00:00Z`, 'completed')),
      ...Array.from({ length: 7 }, (_, i) => booking(`2026-09-1${i}T14:00:00Z`, 'no_show')),
      ...Array.from({ length: 3 }, (_, i) => booking(`2026-09-2${i}T14:00:00Z`, 'cancelled')),
      // …and one at 10 PM Eastern on the 30th, which UTC calls 1 October.
      booking('2026-10-01T02:00:00Z', 'completed'),
      // October: 4 confirmed and past, never marked.
      ...Array.from({ length: 4 }, (_, i) => booking(`2026-10-1${i}T14:00:00Z`, 'confirmed')),
      // 11:30 PM Eastern on 31 October, which UTC calls 1 November.
      booking('2026-11-01T03:30:00Z', 'no_show'),
      // November: 1 completed, 2 confirmed before NOW (unmarked), 3 confirmed after it (not yet).
      booking('2026-11-03T14:00:00Z', 'completed'),
      booking('2026-11-10T14:00:00Z', 'confirmed'),
      booking('2026-11-11T14:00:00Z', 'confirmed'),
      ...Array.from({ length: 3 }, (_, i) => booking(`2026-11-2${i}T14:00:00Z`, 'confirmed')),
      // July: two requests, never answered — nothing to count.
      booking('2026-07-07T14:00:00Z', 'requested'),
      booking('2026-07-08T14:00:00Z', 'requested'),
      // Outside the window either side.
      booking('2026-05-20T14:00:00Z', 'completed'),
      booking('2026-05-21T14:00:00Z', 'completed'),
      ...Array.from({ length: 5 }, (_, i) => booking(`2026-12-0${i + 1}T14:00:00Z`, 'confirmed')),
    )
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await admin.from('bookings').insert(rows.slice(i, i + 500))
      if (error) throw new Error(`bookings: ${error.message}`)
    }

    // ---- the orders and the balance ---------------------------------------------------------
    const order = (created_at: string, amount_cents: number, status = 'paid') => ({
      tenant_id: tenantId,
      client_id: client.id,
      session_count: 1,
      currency: 'usd',
      amount_cents,
      status,
      created_at,
    })
    const { error: oErr } = await admin.from('orders').insert([
      order('2026-06-10T15:00:00Z', 10000),
      order('2026-08-05T15:00:00Z', 25000),
      order('2026-08-06T15:00:00Z', 99900, 'pending'),
      order('2026-08-07T15:00:00Z', 5000, 'refunded'),
      order('2026-11-01T03:00:00Z', 7000), // 11 PM Eastern on 31 October
      order('2026-11-12T15:00:00Z', 3000),
      order('2026-05-20T15:00:00Z', 50000), // before the window
    ])
    if (oErr) throw new Error(`orders: ${oErr.message}`)
    const { error: cErr } = await admin.from('credit_balances').insert({ tenant_id: tenantId, client_id: client.id, balance: 7 })
    if (cErr) throw new Error(`credit_balances: ${cErr.message}`)

    // ---- the report, as the trainer ---------------------------------------------------------
    const r = (await report(trainer.db, tenantId)) as ReportSummary
    const m = (key: string) => r?.months.find((x) => x.month === key)
    ok('the trainer gets a report', !!r)
    ok('six months, newest first, ending with the studio’s month', r?.months.map((x) => x.month).join() === '2026-11,2026-10,2026-09,2026-08,2026-07,2026-06')
    ok('labelled as months', m('2026-08')?.label === 'Aug 2026')
    ok('every one of 1,100 sessions in a month is counted — past the 1000-row cap', m('2026-08')?.sessionsDelivered === 1100)
    ok('10 PM on 30 September is September’s, though UTC says October', m('2026-09')?.sessionsDelivered === 6 && m('2026-10')?.sessionsDelivered === 0)
    ok('no-shows apart from delivered; cancelled sessions nowhere', m('2026-09')?.noShows === 7)
    ok('11:30 PM on 31 October is October’s', m('2026-10')?.noShows === 1 && m('2026-11')?.noShows === 0)
    ok('past sessions still "confirmed" are unmarked, not delivered', m('2026-10')?.sessionsUnmarked === 4 && m('2026-11')?.sessionsUnmarked === 2)
    ok('later this month is not yet unmarked, and next month is not shown', m('2026-11')?.sessionsDelivered === 1 && !m('2026-12'))
    ok('a month with only unanswered requests is a month of zeroes, not a gap', !!m('2026-07') && m('2026-07')!.sessionsDelivered === 0 && m('2026-07')!.sessionsUnmarked === 0)
    ok(
      'revenue is paid orders by month — not pending, not refunded, not before the window',
      m('2026-06')?.revenueCents === 10000 && m('2026-08')?.revenueCents === 25000 && m('2026-07')?.revenueCents === 0,
    )
    ok('an order at 11 PM on 31 October is October’s money', m('2026-10')?.revenueCents === 7000 && m('2026-11')?.revenueCents === 3000)
    ok('the totals add up', r?.totalSessions === 1107 && r?.totalRevenueCents === 45000)
    ok('credits owed is every balance in the workspace', r?.outstandingCredits === 7)

    // On the last evening of November it is still November at the studio — UTC is in December.
    const eve = await report(trainer.db, tenantId, '2026-12-01T03:00:00.000Z')
    ok('at 10 PM Eastern on 30 November the report is still November’s', eve?.months[0]?.month === '2026-11' && eve?.months[5]?.month === '2026-06')

    // ---- who may read it --------------------------------------------------------------------
    const asClient = await client.db.rpc('business_report', { _tenant: tenantId, _now: NOW, _months: 6, _time_zone: 'America/New_York' })
    ok('a client of the workspace gets nothing back', !asClient.error && asClient.data === null)
    ok('…so the page would say the report could not load, not show zeroes', (await report(client.db, tenantId)) === null)
    const other = mk()
    await other.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: PASSWORD })
    const across = await other.rpc('business_report', { _tenant: tenantId, _now: NOW, _months: 6, _time_zone: 'America/New_York' })
    ok('a trainer of another workspace gets nothing back', !across.error && across.data === null)
    const nobody = await mk().rpc('business_report', { _tenant: tenantId, _now: NOW, _months: 6, _time_zone: 'America/New_York' })
    ok('nobody signed out can call it', !!nobody.error)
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
