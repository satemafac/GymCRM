// Proves the push_subscriptions boundary:
//   - a user registers / reads / deletes only their OWN device
//   - a user CANNOT register a device against another profile (forged profile_id)
//   - a user CANNOT read or delete another user's subscription
//   - endpoint is unique (a re-subscribe upserts, it doesn't duplicate)
//   - the table is not anonymously readable
import { createClient } from '@supabase/supabase-js'

const URL = 'http://127.0.0.1:54321'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
const mk = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0,
  fail = 0
const ok = (l, c) => {
  if (c) pass++
  else fail++
  console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`)
}

async function run() {
  const client = mk()
  const trainer = mk()
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({
    email: 'trainer@untapped.dev',
    password: 'devpassword123',
  })

  const { data: cp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'client@untapped.dev')
    .single()
  const { data: tp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'trainer@untapped.dev')
    .single()

  // clean slate
  await admin.from('push_subscriptions').delete().in('profile_id', [cp.id, tp.id])

  const mine = {
    profile_id: cp.id,
    endpoint: 'https://push.example.com/mine',
    p256dh: 'k-mine',
    auth: 'a-mine',
  }

  // --- own device ----------------------------------------------------------
  ok('client registers their own device', !(await client.from('push_subscriptions').insert(mine)).error)

  const { data: seen } = await client.from('push_subscriptions').select('endpoint')
  ok('client sees only their own device', (seen ?? []).length === 1 && seen[0].endpoint === mine.endpoint)

  // --- forged profile_id ---------------------------------------------------
  ok(
    "client CANNOT register a device against another profile",
    !!(
      await client.from('push_subscriptions').insert({
        profile_id: tp.id,
        endpoint: 'https://push.example.com/forged',
        p256dh: 'x',
        auth: 'y',
      })
    ).error,
  )

  // --- reading someone else's device --------------------------------------
  await admin.from('push_subscriptions').insert({
    profile_id: tp.id,
    endpoint: 'https://push.example.com/trainer',
    p256dh: 'k-t',
    auth: 'a-t',
  })
  // Load-bearing for savePushSubscription's ownership check (see lib/push-ownership.ts):
  // that check lets a caller claim someone else's endpoint ONLY by presenting its keys,
  // which is safe precisely because `auth` is a secret no other user can read. Widen this
  // policy and the endpoint-hijack defence collapses with it.
  const { data: crossRead } = await client
    .from('push_subscriptions')
    .select('id')
    .eq('endpoint', 'https://push.example.com/trainer')
  ok("client CANNOT read another user's device", (crossRead ?? []).length === 0)

  const del = await client
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', 'https://push.example.com/trainer')
    .select('id')
  ok("client CANNOT delete another user's device", (del.data ?? []).length === 0)
  const { data: stillThere } = await admin
    .from('push_subscriptions')
    .select('id')
    .eq('endpoint', 'https://push.example.com/trainer')
  ok("trainer's device survived the attempted delete", (stillThere ?? []).length === 1)

  // --- endpoint uniqueness / upsert ---------------------------------------
  const upsert = await admin
    .from('push_subscriptions')
    .upsert(
      { profile_id: cp.id, endpoint: mine.endpoint, p256dh: 'k2', auth: 'a2' },
      { onConflict: 'endpoint' },
    )
  ok('re-subscribe upserts on endpoint (no duplicate)', !upsert.error)
  const { data: dupeCheck } = await admin
    .from('push_subscriptions')
    .select('id')
    .eq('endpoint', mine.endpoint)
  ok('exactly one row per endpoint', (dupeCheck ?? []).length === 1)

  // --- anon ---------------------------------------------------------------
  const anon = mk()
  const { data: anonRead } = await anon.from('push_subscriptions').select('id')
  ok('anonymous cannot read subscriptions', (anonRead ?? []).length === 0)

  // --- own delete ----------------------------------------------------------
  const ownDel = await client
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', mine.endpoint)
    .select('id')
  ok('client deletes their own device', (ownDel.data ?? []).length === 1)

  // cleanup
  await admin.from('push_subscriptions').delete().in('profile_id', [cp.id, tp.id])

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
