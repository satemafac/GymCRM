// Proves the in-app notification boundary: you read your own, a guardian reads their
// dependent's, nobody reads anyone else's, and content is server-authored only.
//
// The client is the suite's own (notif-client-<stamp>@untapped.dev, with a family member of
// their own), swept by prefix at the start and in a finally. Until 2026-11-07 it signed in as the
// seed client and called clear_notifications() and mark_notifications_read() — which act on
// EVERYTHING the caller can see — so every full run marked client@untapped.dev's whole bell read
// and then deleted it, including a package offer a manual walk was about to look at. Owning the
// client also lets the counts be exact. The last assertion compares every other notification —
// and whether it is read — with how the run found them.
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

const PREFIX = 'notif-'
const TITLE = 'VERIFY NOTIF'
const PASSWORD = 'devpassword123'

async function sweep() {
  await admin.from('notifications').delete().like('title', `${TITLE}%`)
  const { data: mine } = await admin.from('profiles').select('id, auth_user_id').like('email', `${PREFIX}%@untapped.dev`)
  const ids = (mine ?? []).map((p) => p.id)
  if (ids.length === 0) return
  const { data: kids } = await admin.from('profiles').select('id').in('managed_by', ids)
  const all = [...ids, ...(kids ?? []).map((k) => k.id)]
  await admin.from('notifications').delete().in('recipient_id', all)
  await admin.from('tenant_members').delete().in('user_id', all)
  await admin.from('profiles').delete().in('id', (kids ?? []).map((k) => k.id))
  for (const p of mine ?? []) if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id)
  await admin.from('profiles').delete().in('id', ids)
}

// Every notification, and whether it is read — what the run must leave as it found it.
async function dbState() {
  const count = async (q) => (await q).count ?? 0
  return JSON.stringify({
    all: await count(admin.from('notifications').select('id', { count: 'exact', head: true })),
    unread: await count(admin.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)),
    profiles: await count(admin.from('profiles').select('id', { count: 'exact', head: true })),
  })
}

async function run() {
  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
    const tenantId = t.id
    const { data: tp } = await admin.from('profiles').select('id').eq('email', 'trainer@untapped.dev').single()

    const email = `${PREFIX}client-${stamp}@untapped.dev`
    const { data: u, error: uErr } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
    if (uErr) throw uErr
    await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: u.user.id, role: 'client', status: 'active' })
    const cpId = u.user.id
    const client = mk(), trainer = mk()
    await client.auth.signInWithPassword({ email, password: PASSWORD })
    await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: PASSWORD })

    const { data: kid } = await client.rpc('add_dependent', { _tenant: tenantId, _full_name: `Notif Kid ${stamp}` })

    await admin.from('notifications').insert([
      { tenant_id: tenantId, recipient_id: cpId, type: 'booking_approved', title: `${TITLE} to-client` },
      { tenant_id: tenantId, recipient_id: tp.id, type: 'booking_requested', title: `${TITLE} to-trainer` },
      { tenant_id: tenantId, recipient_id: kid, type: 'booking_approved', title: `${TITLE} to-kid` },
    ])

    const titles = async (db) => {
      const { data } = await db.from('notifications').select('title').eq('tenant_id', tenantId).like('title', `${TITLE}%`)
      return (data ?? []).map((n) => n.title.replace(`${TITLE} `, '')).sort()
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
      .insert({ tenant_id: tenantId, recipient_id: cpId, type: 'booking_approved', title: `${TITLE} forged` })
    ok('client CANNOT insert a notification', !!insErr)

    const { data: upd } = await client
      .from('notifications')
      .update({ title: 'tampered' })
      .eq('title', `${TITLE} to-client`)
      .select('id')
    ok('client CANNOT edit notification content', (upd ?? []).length === 0)

    // Marking read goes through the RPC, scoped to what you may see. The client is the suite's
    // own, so exactly two: theirs and their dependent's.
    const { data: n1 } = await client.rpc('mark_notifications_read')
    ok('mark_notifications_read marks own + dependent (exactly 2)', n1 === 2)
    const { data: after } = await client.from('notifications').select('read_at').eq('tenant_id', tenantId)
    ok('all visible rows now read', (after ?? []).length === 2 && (after ?? []).every((r) => r.read_at !== null))

    const { data: trainerUnread } = await admin
      .from('notifications')
      .select('read_at')
      .eq('recipient_id', tp.id)
      .eq('title', `${TITLE} to-trainer`)
      .single()
    ok("the trainer's notification was NOT marked read by the client", trainerUnread.read_at === null)

    // --- clear_notifications: deletes only the caller's own ---------------------
    // A client clearing their feed must not delete the trainer's — the delete is scoped by
    // recipient the same way mark-read is.
    const { data: cleared } = await client.rpc('clear_notifications')
    ok('clear_notifications removes the caller own + dependent rows (exactly 2)', cleared === 2)

    const { count: clientLeft } = await admin
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .in('recipient_id', [cpId, kid])
    ok('the client and dependent feed is now empty', clientLeft === 0)

    const { count: trainerLeft } = await admin
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('recipient_id', tp.id)
      .eq('title', `${TITLE} to-trainer`)
    ok("the trainer's notification survived the client's clear", trainerLeft === 1)

    // Dismissing a specific id: a client cannot delete the trainer's by passing its id.
    const { data: trainerNote } = await admin
      .from('notifications')
      .select('id')
      .eq('recipient_id', tp.id)
      .eq('title', `${TITLE} to-trainer`)
      .single()
    const { data: forgedClear } = await client.rpc('clear_notifications', { _ids: [trainerNote.id] })
    ok("client CANNOT dismiss the trainer's notification by id (0 deleted)", forgedClear === 0)

    const { error: anonClear } = await mk().rpc('clear_notifications')
    ok('a signed-out caller CANNOT clear notifications', !!anonClear)
  } finally {
    await sweep()
  }
  ok('every other notification is as the run found it, read or not', (await dbState()) === before)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(async (e) => {
  console.error('FATAL', e)
  await sweep().catch(() => {})
  process.exit(2)
})
