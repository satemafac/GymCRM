// In-app messaging — the boundary around private conversations.
//
// This is the most sensitive free text in the product: a client telling their coach about
// an injury, a bad week, their weight. Every assertion runs as the role the app actually
// runs as (a client's or trainer's own JWT). The service-role client is used only to set up
// fixtures and read ground truth, never to prove a boundary — CLAUDE.md records a suite that
// passed that way over a feature that could never work.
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

const stamp = Date.now()
const made = { users: [], profiles: [], tenants: [] }

/** A signed-in client of the given tenant, with a real auth user. */
async function newClient(tenantId, label) {
  const email = `msg-${label}-${stamp}@untapped.dev`
  const { data: u } = await admin.auth.admin.createUser({
    email,
    password: 'devpassword123',
    email_confirm: true,
  })
  made.users.push(u.user.id)
  await admin
    .from('tenant_members')
    .insert({ tenant_id: tenantId, user_id: u.user.id, role: 'client', status: 'active' })
  const db = mk()
  await db.auth.signInWithPassword({ email, password: 'devpassword123' })
  return { db, id: u.user.id }
}

async function run() {
  const trainer = mk(),
    client = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const idOf = async (email) =>
    (await admin.from('profiles').select('id').eq('email', email).single()).data.id
  const clientId = await idOf('client@untapped.dev')
  const trainerId = await idOf('trainer@untapped.dev')

  // A second client in the SAME tenant — the leak that matters most is sideways.
  const other = await newClient(tenantId, 'other')

  const send = (db, args) =>
    db.from('messages').insert({ tenant_id: tenantId, ...args }).select('*').single()

  // ---- a client in their own thread ---------------------------------------
  const mine = await send(client, { client_id: clientId, author_id: clientId, body: 'Knee felt off today' })
  ok('a client can message their trainer', !mine.error)
  ok('it is recorded as NOT from staff', mine.data?.from_staff === false)

  // ---- forgery -------------------------------------------------------------
  const forgedSide = await send(client, {
    client_id: clientId,
    author_id: clientId,
    body: 'forged',
    from_staff: true,
  })
  ok(
    'a client CANNOT forge from_staff=true — the trigger overwrites it',
    forgedSide.error || forgedSide.data?.from_staff === false,
  )

  const preRead = await send(client, {
    client_id: clientId,
    author_id: clientId,
    body: 'pre-read',
    read_at: new Date().toISOString(),
  })
  ok('a message cannot arrive already read', preRead.error || preRead.data?.read_at === null)

  const impersonate = await send(client, { client_id: clientId, author_id: trainerId, body: 'from "trainer"' })
  ok('a client CANNOT send in the trainer’s name', !!impersonate.error)

  // ---- sideways: another client's thread ---------------------------------
  const intoOther = await send(client, { client_id: other.id, author_id: clientId, body: 'hi' })
  ok('a client CANNOT post into another client’s thread', !!intoOther.error)

  await send(other.db, { client_id: other.id, author_id: other.id, body: 'private to me' })
  const { data: peek } = await client.from('messages').select('body').eq('client_id', other.id)
  ok('a client CANNOT read another client’s thread', (peek ?? []).length === 0)

  const { data: all } = await client.from('messages').select('client_id')
  ok(
    'a client reading "everything" sees only their own thread',
    (all ?? []).length > 0 && (all ?? []).every((m) => m.client_id === clientId),
  )

  // ---- staff ---------------------------------------------------------------
  const reply = await send(trainer, { client_id: clientId, author_id: trainerId, body: 'Ice it tonight' })
  ok('staff can reply', !reply.error)
  ok('and it is recorded as from staff', reply.data?.from_staff === true)

  const { data: staffView } = await trainer
    .from('messages')
    .select('client_id')
    .in('client_id', [clientId, other.id])
  const threads = new Set((staffView ?? []).map((m) => m.client_id))
  ok('staff read every thread in their tenant', threads.has(clientId) && threads.has(other.id))

  // A thread must be keyed on a CLIENT of this tenant.
  const onStaff = await send(trainer, { client_id: trainerId, author_id: trainerId, body: 'note to self' })
  ok('a thread cannot be opened on a staff member', !!onStaff.error)

  // ---- another tenant ------------------------------------------------------
  const { data: t2 } = await admin
    .from('tenants')
    .insert({ name: `Other Gym ${stamp}`, slug: `other-gym-${stamp}` })
    .select('id')
    .single()
  made.tenants.push(t2.id)
  const { data: u2 } = await admin.auth.admin.createUser({
    email: `msg-staff2-${stamp}@untapped.dev`,
    password: 'devpassword123',
    email_confirm: true,
  })
  made.users.push(u2.user.id)
  await admin
    .from('tenant_members')
    .insert({ tenant_id: t2.id, user_id: u2.user.id, role: 'owner', status: 'active' })
  const outsider = mk()
  await outsider.auth.signInWithPassword({ email: `msg-staff2-${stamp}@untapped.dev`, password: 'devpassword123' })

  const { data: foreign } = await outsider.from('messages').select('id').eq('tenant_id', tenantId)
  ok('staff of another tenant read NOTHING here', (foreign ?? []).length === 0)

  const crossPost = await outsider
    .from('messages')
    .insert({ tenant_id: tenantId, client_id: clientId, author_id: u2.user.id, body: 'hello' })
    .select('id')
  ok('staff of another tenant CANNOT post into this one', !!crossPost.error)

  // ---- read receipts -------------------------------------------------------
  const unreadFor = async (side) =>
    (
      await admin
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', clientId)
        .eq('from_staff', side)
        .is('read_at', null)
    ).count

  ok('before anyone reads, the trainer’s reply is unread', (await unreadFor(true)) >= 1)

  const clientRead = await client.rpc('mark_thread_read', { _tenant: tenantId, _client: clientId })
  ok('a client can mark their thread read', !clientRead.error)
  ok('which clears the TRAINER’s messages', (await unreadFor(true)) === 0)
  ok('and leaves their own untouched — no self-read receipts', (await unreadFor(false)) >= 1)

  const staffRead = await trainer.rpc('mark_thread_read', { _tenant: tenantId, _client: clientId })
  ok('staff can mark a thread read', !staffRead.error)
  ok('which clears the CLIENT’s messages', (await unreadFor(false)) === 0)

  const otherRead = await client.rpc('mark_thread_read', { _tenant: tenantId, _client: other.id })
  ok('a client CANNOT mark another client’s thread read', !!otherRead.error)

  // ---- no edit, no delete --------------------------------------------------
  const edit = await client
    .from('messages')
    .update({ body: 'I never said that' })
    .eq('id', mine.data.id)
    .select('id')
  ok('a sent message CANNOT be edited', !!edit.error || (edit.data ?? []).length === 0)

  const moved = await client
    .from('messages')
    .update({ client_id: other.id })
    .eq('id', mine.data.id)
    .select('id')
  ok('a message CANNOT be moved onto another thread', !!moved.error || (moved.data ?? []).length === 0)

  const del = await client.from('messages').delete().eq('id', mine.data.id).select('id')
  ok('a sent message CANNOT be deleted', !!del.error || (del.data ?? []).length === 0)

  const survived = await admin.from('messages').select('body, client_id').eq('id', mine.data.id).single()
  ok(
    'and it is exactly as sent',
    survived.data?.body === 'Knee felt off today' && survived.data?.client_id === clientId,
  )

  // ---- the body ------------------------------------------------------------
  const blank = await send(client, { client_id: clientId, author_id: clientId, body: '   ' })
  ok('a blank message is refused', !!blank.error)
  const huge = await send(client, { client_id: clientId, author_id: clientId, body: 'x'.repeat(4001) })
  ok('an over-long message is refused', !!huge.error)

  // ---- a guardian speaks for a dependent, in their own name ----------------
  const { data: dep } = await client.rpc('add_dependent', {
    _tenant: tenantId,
    _full_name: `Kid ${stamp}`,
    _guardian: clientId,
  })
  if (dep) made.profiles.push(dep)
  const forKid = await send(client, { client_id: dep, author_id: clientId, body: 'Can Sam come Thursday?' })
  ok('a guardian can write on their dependent’s thread', !forKid.error)
  ok('in the guardian’s own name', forKid.data?.author_id === clientId)

  const asKid = await send(client, { client_id: dep, author_id: dep, body: 'pretending' })
  ok('a guardian CANNOT write in the dependent’s name', !!asKid.error)

  const { data: kidThread } = await other.db.from('messages').select('id').eq('client_id', dep)
  ok('an unrelated client CANNOT read a dependent’s thread', (kidThread ?? []).length === 0)

  // ---- cleanup -------------------------------------------------------------
  await admin.from('messages').delete().eq('tenant_id', tenantId)
  await admin.from('messages').delete().in('tenant_id', made.tenants)
  for (const p of made.profiles) {
    await admin.from('tenant_members').delete().eq('user_id', p)
    await admin.from('profiles').delete().eq('id', p)
  }
  for (const u of made.users) {
    await admin.from('tenant_members').delete().eq('user_id', u)
    await admin.auth.admin.deleteUser(u)
  }
  for (const tid of made.tenants) await admin.from('tenants').delete().eq('id', tid)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
