// Proves the in-app notification boundary: you read your own, a guardian reads their
// dependent's, nobody reads anyone else's, and content is server-authored only.
import { createClient } from '@supabase/supabase-js'

const URL = 'http://127.0.0.1:54321'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const mk = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0, fail = 0
const ok = (l, c) => {
  if (c) pass++
  else fail++
  console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`)
}

async function run() {
  const client = mk(), trainer = mk()
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const { data: cp } = await admin.from('profiles').select('id').eq('email', 'client@untapped.dev').single()
  const { data: tp } = await admin.from('profiles').select('id').eq('email', 'trainer@untapped.dev').single()

  await admin.from('profiles').delete().eq('full_name', 'Notif Kid')
  const { data: kid } = await client.rpc('add_dependent', { _tenant: tenantId, _full_name: 'Notif Kid' })

  await admin.from('notifications').delete().eq('title', 'to-client')
  await admin.from('notifications').delete().eq('title', 'to-trainer')
  await admin.from('notifications').delete().eq('title', 'to-kid')

  await admin.from('notifications').insert([
    { tenant_id: tenantId, recipient_id: cp.id, type: 'booking_approved', title: 'to-client' },
    { tenant_id: tenantId, recipient_id: tp.id, type: 'booking_requested', title: 'to-trainer' },
    { tenant_id: tenantId, recipient_id: kid, type: 'booking_approved', title: 'to-kid' },
  ])

  const titles = async (db) => {
    const { data } = await db.from('notifications').select('title').eq('tenant_id', tenantId)
    return (data ?? []).map((n) => n.title).sort()
  }

  const clientSees = await titles(client)
  ok('client sees their own notification', clientSees.includes('to-client'))
  ok("client sees their dependent's notification", clientSees.includes('to-kid'))
  ok("client CANNOT see the trainer's", !clientSees.includes('to-trainer'))

  const trainerSees = await titles(trainer)
  ok('trainer sees their own', trainerSees.includes('to-trainer'))
  ok("trainer CANNOT see the client's", !trainerSees.includes('to-client'))
  ok("trainer CANNOT see the dependent's", !trainerSees.includes('to-kid'))

  // Content is server-authored: no insert/update/delete policies exist.
  const { error: insErr } = await client
    .from('notifications')
    .insert({ tenant_id: tenantId, recipient_id: cp.id, type: 'booking_approved', title: 'forged' })
  ok('client CANNOT insert a notification', !!insErr)

  const { data: upd } = await client
    .from('notifications')
    .update({ title: 'tampered' })
    .eq('title', 'to-client')
    .select('id')
  ok('client CANNOT edit notification content', (upd ?? []).length === 0)

  // Marking read goes through the RPC, scoped to what you may see.
  // >= 2, not === 2. The RPC marks everything the caller can see, and other features now
  // write notifications too — a check_in_due row left by the reminder cron made this fail
  // on an exact count while nothing was actually wrong. What matters is that BOTH the
  // client's own and their dependent's were marked; the two assertions below prove the
  // scoping, which is the real security property.
  const { data: n1 } = await client.rpc('mark_notifications_read')
  ok('mark_notifications_read marks own + dependent (>=2 rows)', n1 >= 2)
  const { data: after } = await client
    .from('notifications')
    .select('read_at')
    .eq('tenant_id', tenantId)
  ok('all visible rows now read', (after ?? []).every((r) => r.read_at !== null))

  const { data: trainerUnread } = await admin
    .from('notifications')
    .select('read_at')
    .eq('recipient_id', tp.id)
    .eq('title', 'to-trainer')
    .single()
  ok("the trainer's notification was NOT marked read by the client", trainerUnread.read_at === null)

  // --- clear_notifications: deletes only the caller's own ---------------------
  // A client clearing their feed must not delete the trainer's — the delete is scoped by
  // recipient the same way mark-read is.
  const { data: cleared } = await client.rpc('clear_notifications')
  ok('clear_notifications removes the caller own + dependent rows', cleared >= 2)

  const { count: clientLeft } = await admin
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .in('recipient_id', [cp.id, kid])
  ok('the client and dependent feed is now empty', clientLeft === 0)

  const { count: trainerLeft } = await admin
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('recipient_id', tp.id)
    .eq('title', 'to-trainer')
  ok("the trainer's notification survived the client's clear", trainerLeft === 1)

  // Dismissing a specific id: a client cannot delete the trainer's by passing its id.
  const { data: trainerNote } = await admin
    .from('notifications')
    .select('id')
    .eq('recipient_id', tp.id)
    .eq('title', 'to-trainer')
    .single()
  const { data: forgedClear } = await client.rpc('clear_notifications', { _ids: [trainerNote.id] })
  ok("client CANNOT dismiss the trainer's notification by id (0 deleted)", forgedClear === 0)

  const { error: anonClear } = await mk().rpc('clear_notifications')
  ok('a signed-out caller CANNOT clear notifications', !!anonClear)

  // cleanup
  await admin.from('notifications').delete().in('title', ['to-client', 'to-trainer', 'to-kid'])
  await admin.from('tenant_members').delete().eq('user_id', kid)
  await admin.from('profiles').delete().eq('id', kid)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => { console.error('FATAL', e); process.exit(2) })
