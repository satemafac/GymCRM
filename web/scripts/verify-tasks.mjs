// The trainer's to-do list (O12) — who may read and write it. The pure half (how it is grouped)
// is verify-tasks.ts.
//
// The property that matters: a task is STAFF-ONLY. "Chase Priya about her missed payment" names
// a client, and that client must never be able to read it — not even a task about themselves.
// Then the boundary on the optional client link: it can only name someone on THIS roster.
//
// Assertions run as the role the app runs as; the service role only sets up fixtures and reads
// ground truth. Safe to run twice in a row.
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

// The studio's date, the way the app and due_task_count work it out (America/New_York here:
// the seed workspace's location).
const ymd = (offsetDays) => {
  const d = new Date(Date.now() + offsetDays * 864e5)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d)
}

async function run() {
  const trainer = mk(),
    client = mk(),
    anon = mk()
  const { data: tAuth } = await trainer.auth.signInWithPassword({
    email: 'trainer@untapped.dev',
    password: 'devpassword123',
  })
  const { data: cAuth } = await client.auth.signInWithPassword({
    email: 'client@untapped.dev',
    password: 'devpassword123',
  })
  const trainerId = tAuth.user.id
  const clientId = cAuth.user.id
  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const stamp = Date.now()
  const made = []

  // ---- the trainer's own list ----------------------------------------------
  const add = (row, as = trainer) =>
    as.from('tasks').insert({ tenant_id: tenantId, ...row }).select('id, created_by, client_id').single()

  const a = await add({ title: `Chase her about the missed payment ${stamp}`, due_on: ymd(-2), client_id: clientId })
  ok('a trainer can add a task about a client', !a.error && !!a.data)
  made.push(a.data?.id)
  ok('it records who wrote it', a.data?.created_by === trainerId)
  const b = await add({ title: `Order resistance bands ${stamp}`, due_on: ymd(0) })
  const c = await add({ title: `Plan November ${stamp}`, due_on: ymd(5) })
  const d = await add({ title: `Someday ${stamp}` })
  const e = await add({ title: `Already done ${stamp}`, due_on: ymd(-1), done_at: new Date().toISOString() })
  made.push(b.data?.id, c.data?.id, d.data?.id, e.data?.id)

  const { data: mine } = await trainer.from('tasks').select('id').ilike('title', `%${stamp}`)
  ok('the trainer reads his whole list', (mine ?? []).length === 5)

  // ---- staff-only ------------------------------------------------------------
  const { data: seen } = await client.from('tasks').select('id, title').eq('tenant_id', tenantId)
  ok('a client reads NO tasks — not even the one about them', (seen ?? []).length === 0)
  const cAdd = await add({ title: `client wrote this ${stamp}` }, client)
  ok('a client CANNOT add a task', !!cAdd.error)
  const cDone = await client.from('tasks').update({ done_at: new Date().toISOString() }).eq('id', a.data.id).select('id')
  ok('a client CANNOT tick one off', !!cDone.error || (cDone.data ?? []).length === 0)
  const { data: aSel } = await anon.from('tasks').select('id')
  ok('a signed-out caller reads nothing', (aSel ?? []).length === 0)
  const anonAdd = await anon.from('tasks').insert({ tenant_id: tenantId, title: 'anon' })
  ok('a signed-out caller CANNOT add a task', !!anonAdd.error)

  // ---- the client link stays on the roster ------------------------------------
  const ownId = await add({ title: `About myself ${stamp}`, client_id: trainerId })
  ok('a task CANNOT name a staff member as its client', !!ownId.error)
  if (ownId.data?.id) made.push(ownId.data.id)

  const { data: rival } = await admin
    .from('tenants')
    .insert({ name: `Rival ${stamp}`, slug: `rival-tasks-${stamp}` })
    .select('id')
    .single()
  const email = `tasks-rival-${stamp}@untapped.dev`
  const { data: u } = await admin.auth.admin.createUser({ email, password: 'devpassword123', email_confirm: true })
  await admin
    .from('tenant_members')
    .insert({ tenant_id: rival.id, user_id: u.user.id, role: 'client', status: 'active' })
  const foreign = await add({ title: `Poach their client ${stamp}`, client_id: u.user.id })
  ok('a task CANNOT name another workspace’s client', !!foreign.error && /roster/.test(foreign.error.message))
  const retarget = await trainer.from('tasks').update({ client_id: u.user.id }).eq('id', b.data.id).select('id')
  ok('nor be re-pointed at one afterwards', !!retarget.error)

  // ---- the rules on the row ----------------------------------------------------
  const blank = await add({ title: '   ' })
  ok('a blank task is refused', !!blank.error)
  const long = await add({ title: 'x'.repeat(301) })
  ok('a 301-character task is refused', !!long.error)

  const tick = await trainer.from('tasks').update({ done_at: new Date().toISOString() }).eq('id', c.data.id).select('done_at').single()
  ok('a trainer ticks a task off', !!tick.data?.done_at)
  const untick = await trainer.from('tasks').update({ done_at: null }).eq('id', c.data.id).select('done_at').single()
  ok('and can untick it', untick.data && untick.data.done_at === null)

  // ---- the badge -------------------------------------------------------------------
  // Two of ours count: the late one and today's. Not the future one, the undated one, or the
  // finished one. Other fixtures from other suites may exist, so count ours by difference.
  const { data: before } = await trainer.rpc('due_task_count', { _tenant: tenantId })
  await admin.from('tasks').update({ done_at: new Date().toISOString() }).in('id', [a.data.id, b.data.id])
  const { data: after } = await trainer.rpc('due_task_count', { _tenant: tenantId })
  ok('the badge counts open tasks due today or earlier (2 of ours)', before - after === 2)
  await admin.from('tasks').update({ done_at: null }).in('id', [a.data.id, b.data.id])
  const { data: forClient } = await client.rpc('due_task_count', { _tenant: tenantId })
  ok('a client calling the count gets 0', forClient === 0)

  // ---- grants ----------------------------------------------------------------------
  const svc = await admin.from('tasks').insert({ tenant_id: tenantId, title: `Filed by a webhook ${stamp}` }).select('id').single()
  ok('the service role can file a task (a webhook or cron will)', !svc.error)
  made.push(svc.data?.id)

  const del = await trainer.from('tasks').delete().eq('id', d.data.id).select('id')
  ok('a trainer deletes a task', (del.data ?? []).length === 1)

  // ---- cleanup -----------------------------------------------------------------------
  // By stamp, not only by id: when a guard is broken (or broken on purpose, to prove this suite
  // can fail), a write that should have been refused succeeds and is not in `made`.
  await admin.from('tasks').delete().in('id', made.filter(Boolean))
  await admin.from('tasks').delete().ilike('title', `%${stamp}%`)
  await admin.from('tenant_members').delete().eq('tenant_id', rival.id)
  await admin.auth.admin.deleteUser(u.user.id)
  // Deleting the auth user does not delete the profile: profiles carry their own id and an
  // `auth_user_id ... on delete set null` (family sub-accounts have no login), so it has to go
  // explicitly or every run leaves one behind.
  await admin.from('profiles').delete().eq('id', u.user.id)
  await admin.from('tenants').delete().eq('id', rival.id)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
