// Programs ending (O26, 20261124000001) — in the database, as the real roles.
//
// What must hold:
//   * a client's current block is their latest-starting one not stopped early; it ends on the
//     last day of its last week;
//   * Today lists it from 7 days before its end to 14 days after — not before, not after, not
//     once the next block is on, not for a stopped block or a client who has left;
//   * the trainer is told once per block, from 7 days before its end through the end day, and
//     a block that already ran out is not news;
//   * the list is staff-only (a client gets nothing, not even their own); the claim is the
//     service role's alone; another studio's blocks are never read or marked;
//   * the notice reaches the trainer's bell with the words and the link.
//
// The studio is the suite's own (pe-<stamp>) with an Eastern location, so the claim's "today"
// is computed here the same way. Swept by prefix at the start and in a finally; the last
// assertion compares everyone else with how the run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'

config({ path: '.env.local' })
// The notifier loads the email and push modules: a suite must never mail or push anyone.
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

const PREFIX = 'pe-'
const PASSWORD = 'devpassword123'
const ZONE = 'America/New_York'
const today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const shift = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    for (const table of ['notifications', 'client_programs', 'tenant_members', 'locations'] as const) {
      await admin.from(table).delete().eq('tenant_id', t.id)
    }
    await admin.from('tenants').delete().eq('id', t.id)
  }
  const { data: people } = await admin.from('profiles').select('id, auth_user_id').or(`email.like.${PREFIX}%@untapped.dev,full_name.like.PE %`)
  for (const p of people ?? []) {
    if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id as string)
    await admin.from('profiles').delete().eq('id', p.id)
  }
}

async function dbState() {
  const count = async (table: string) => (await admin.from(table).select('id', { count: 'exact', head: true })).count ?? 0
  const out: Record<string, number> = {}
  for (const t of ['tenants', 'profiles', 'client_programs', 'notifications', 'tenant_members']) out[t] = await count(t)
  const { count: marked } = await admin.from('client_programs').select('id', { count: 'exact', head: true }).not('refresh_noticed_at', 'is', null)
  out.marked = marked ?? 0
  return JSON.stringify(out)
}

async function run() {
  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const studio = async (tag: string) => {
      const { data: t, error } = await admin.from('tenants').insert({ name: `PE ${tag} ${stamp}`, slug: `${PREFIX}${tag}-${stamp}`, policies: {} }).select('id').single()
      if (error || !t) throw new Error(`tenant: ${error?.message}`)
      await admin.from('locations').insert({ tenant_id: t.id, name: `PE ${tag}`, slug: `pe-${tag}`, timezone: ZONE })
      return t.id as string
    }
    const tenantId = await studio('main')
    const rivalId = await studio('rival')

    const login = async (who: string, role: 'owner' | 'client', tenant = tenantId) => {
      const email = `${PREFIX}${who}-${stamp}@untapped.dev`
      const { data: u, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
      if (error || !u.user) throw new Error(`createUser: ${error?.message}`)
      await admin.from('profiles').update({ full_name: `PE ${who}` }).eq('id', u.user.id)
      await admin.from('tenant_members').insert({ tenant_id: tenant, user_id: u.user.id, role, status: 'active' })
      const db = mk()
      await db.auth.signInWithPassword({ email, password: PASSWORD })
      return { db, id: u.user.id }
    }
    const owner = await login('owner', 'owner')
    const clientLogin = await login('client', 'client')

    // A client without a login, on the roster (or not), for each case.
    const person = async (name: string, status: 'active' | 'inactive' = 'active', tenant = tenantId) => {
      const { data } = await admin.from('profiles').insert({ full_name: `PE ${name} ${stamp}` }).select('id').single()
      await admin.from('tenant_members').insert({ tenant_id: tenant, user_id: data!.id, role: 'client', status })
      return data!.id as string
    }
    // A 6-week block ending `k` days from today (or starting `start` days from today).
    const block = async (client: string, title: string, k: number, extra: Record<string, unknown> = {}, tenant = tenantId) => {
      const start = shift(today, k - (6 * 7 - 1))
      const { data, error } = await admin.from('client_programs')
        .insert({ tenant_id: tenant, client_id: client, title, weeks: 6, start_on: start, ...extra }).select('id').single()
      if (error) throw new Error(`block ${title}: ${error.message}`)
      return data!.id as string
    }

    const C = {
      in5: await person('in5'), in10: await person('in10'), ranOut3: await person('ranOut3'), ranOut20: await person('ranOut20'),
      nextOn: await person('nextOn'), stopped: await person('stopped'), left: await person('left'),
      today: await person('today'), in7: await person('in7'), in8: await person('in8'), ranOut14: await person('ranOut14'), ranOut15: await person('ranOut15'),
    }
    const B = {
      in5: await block(C.in5, 'Block in5', 5),
      in10: await block(C.in10, 'Block in10', 10),
      ranOut3: await block(C.ranOut3, 'Block ranOut3', -3),
      ranOut20: await block(C.ranOut20, 'Block ranOut20', -20),
      nextOnOld: await block(C.nextOn, 'Block nextOn old', 3),
      stopped: await block(C.stopped, 'Block stopped', 2, { ended_at: new Date().toISOString() }),
      left: await block(C.left, 'Block left', 4),  // they leave below, after it was put on
      today: await block(C.today, 'Block today', 0),
      in7: await block(C.in7, 'Block in7', 7),
      in8: await block(C.in8, 'Block in8', 8),
      ranOut14: await block(C.ranOut14, 'Block ranOut14', -14),
      ranOut15: await block(C.ranOut15, 'Block ranOut15', -15),
    }
    // The roster guard only lets a block go on a current client; this one then leaves.
    await admin.from('tenant_members').update({ status: 'inactive' }).eq('tenant_id', tenantId).eq('user_id', C.left)
    // The next block is on: it starts the day after the old one ends.
    await admin.from('client_programs').insert({ tenant_id: tenantId, client_id: C.nextOn, title: 'Block nextOn new', weeks: 6, start_on: shift(today, 4) })
    // Another studio's block, due the same way — never this studio's business.
    const rivalClient = await person('rival', 'active', rivalId)
    const rivalBlock = await block(rivalClient, 'Rival block', 5, {}, rivalId)

    // ---- Today's list ------------------------------------------------------------------------------
    const list = async (db = owner.db, tenant = tenantId) => db.rpc('programs_ending', { _tenant: tenant, _today: today })
    const { data: rows, error: listErr } = await list()
    const got = new Map(((rows ?? []) as { client_id: string; title: string; ends_on: string }[]).map((r) => [r.client_id, r]))
    ok('the trainer reads the list', !listErr, listErr?.message)
    ok('a block ending in 5 days is on it, ending the last day of its 6th week',
      got.get(C.in5)?.ends_on === shift(today, 5) && got.get(C.in5)?.title === 'Block in5', got.get(C.in5))
    ok('from 7 days out (7 yes, 8 no), and on its last day', got.has(C.in7) && !got.has(C.in8) && got.has(C.today))
    ok('a block that ran out stays for 14 days (3 and 14 yes, 15 and 20 no)',
      got.has(C.ranOut3) && got.has(C.ranOut14) && !got.has(C.ranOut15) && !got.has(C.ranOut20))
    ok('10 days out is not yet', !got.has(C.in10))
    ok('once the next block is on, the old one is not listed', !got.has(C.nextOn))
    ok('a block stopped early is not listed', !got.has(C.stopped))
    ok('a client who has left is not listed', !got.has(C.left))
    const expected = [C.in5, C.in7, C.today, C.ranOut3, C.ranOut14]
    ok('exactly those five', got.size === expected.length && expected.every((id) => got.has(id)), [...got.values()].map((r) => r.title))
    const asClient = await list(clientLogin.db)
    ok('a client gets nothing — not even a block of their own', !asClient.error && (asClient.data as unknown[]).length === 0, asClient.error?.message)
    await block(clientLogin.id, 'The client’s own block', 2)
    const asClient2 = await list(clientLogin.db)
    ok('(with a block of their own ending in 2 days)', !asClient2.error && (asClient2.data as unknown[]).length === 0)
    ok('nobody signed out can ask', !!(await list(mk())).error)
    const peek = await list(owner.db, rivalId)
    ok('the trainer gets nothing from another studio', !peek.error && (peek.data as unknown[]).length === 0)

    // ---- the heads-up ---------------------------------------------------------------------------
    ok('a trainer cannot run the claim', !!(await owner.db.rpc('claim_programs_ending', { _tenant: tenantId })).error)
    ok('nor anyone signed out', !!(await mk().rpc('claim_programs_ending', { _tenant: tenantId })).error)
    const first = await admin.rpc('claim_programs_ending', { _tenant: tenantId })
    const claimed = new Map(((first.data ?? []) as { client_id: string; ends_on: string; today: string }[]).map((r) => [r.client_id, r]))
    ok('the claim runs as the service role', !first.error, first.error?.message)
    ok('it takes the blocks ending today through 7 days out (0, 2, 5, 7)',
      claimed.has(C.today) && claimed.has(C.in5) && claimed.has(C.in7) && claimed.has(clientLogin.id) && claimed.size === 4,
      [...claimed.keys()])
    ok('not 8 or 10 days out, nor one that already ran out', !claimed.has(C.in8) && !claimed.has(C.in10) && !claimed.has(C.ranOut3))
    ok('not one with its next block on, a stopped one, or a client who left', !claimed.has(C.nextOn) && !claimed.has(C.stopped) && !claimed.has(C.left))
    ok('it says which studio day it counted from', claimed.get(C.in5)?.today === today, claimed.get(C.in5))
    const again = await admin.rpc('claim_programs_ending', { _tenant: tenantId })
    ok('a second run sends nothing: once per block', !again.error && (again.data as unknown[]).length === 0, again.data)
    const { data: marks } = await admin.from('client_programs').select('id, refresh_noticed_at').in('id', [B.in5, B.in10, B.ranOut3])
    const mark = new Map((marks ?? []).map((m) => [m.id, m.refresh_noticed_at]))
    ok('the block is marked, the others are not', !!mark.get(B.in5) && !mark.get(B.in10) && !mark.get(B.ranOut3))
    const { data: rival } = await admin.from('client_programs').select('refresh_noticed_at').eq('id', rivalBlock).single()
    ok('another studio’s block is left alone', rival?.refresh_noticed_at === null)

    // ---- the notice reaches the bell --------------------------------------------------------------
    const { notifyProgramEnding } = await import('../src/lib/notifications')
    const { programEndingNotice } = await import('../src/lib/program-refresh')
    await notifyProgramEnding({ tenantId, clientId: C.in5, programTitle: 'Block in5', endsOn: shift(today, 5), today })
    const { data: bell } = await owner.db.from('notifications').select('type, title, body, link').eq('tenant_id', tenantId)
    const want = programEndingNotice(`PE in5 ${stamp}`, 'Block in5', shift(today, 5), today)
    const n = (bell ?? [])[0]
    ok('the trainer’s bell has it, read as the trainer', (bell ?? []).length === 1 && n?.type === 'program_ending', bell)
    ok('with the words and a link to the client’s Training', n?.title === want.title && n?.body === want.body
      && n?.link === `/dashboard/clients/${C.in5}#training`, n)
    const { data: clientBell } = await clientLogin.db.from('notifications').select('id').eq('tenant_id', tenantId)
    ok('and no client is told', (clientBell ?? []).length === 0)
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
