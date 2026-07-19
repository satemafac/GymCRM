// Proves least-privilege grants: every write the app really performs still works, the
// writes that should go through RPCs/service-role stay blocked, and TRUNCATE — which
// ignores RLS entirely — is no longer held by client roles.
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
  const trainer = mk(), client = mk(), anon = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const { data: cp } = await admin.from('profiles').select('id').eq('email', 'client@untapped.dev').single()
  const tenantId = t.id

  // --- writes the app performs with the caller's own client ---
  const { data: loc, error: e1 } = await trainer
    .from('locations')
    .insert({ tenant_id: tenantId, name: 'Grants Gym', slug: 'grants-gym', timezone: 'America/New_York' })
    .select('id')
    .single()
  ok('trainer creates a location', !e1 && !!loc)

  const { error: e2 } = await trainer
    .from('packages')
    .insert({ tenant_id: tenantId, name: 'Grants Pack', kind: 'package', session_count: 5, price_cents: 1000, currency: 'usd' })
  ok('trainer creates a package', !e2)

  const { error: e3 } = await trainer.from('availability_rules').insert({
    tenant_id: tenantId, location_id: loc?.id ?? null, weekday: 3,
    start_time: '09:00', end_time: '12:00', slot_minutes: 60,
  })
  ok('trainer creates an availability rule', !e3)

  const { error: e4 } = await trainer.from('availability_blocks').insert({
    tenant_id: tenantId, location_id: loc?.id ?? null,
    starts_at: new Date(Date.now() + 864e5).toISOString(),
    ends_at: new Date(Date.now() + 864e5 + 36e5).toISOString(),
    reason: 'grants check',
  })
  ok('trainer blocks time (decline-and-block path)', !e4)

  const { error: e5 } = await trainer
    .from('tenant_members')
    .update({ location_id: loc?.id ?? null })
    .eq('tenant_id', tenantId)
    .eq('user_id', cp.id)
  ok('trainer assigns a client location', !e5)

  const { error: e6 } = await trainer.from('invitations').insert({
    tenant_id: tenantId, email: `grants-${Date.now()}@example.test`, role: 'client',
    token: crypto.randomUUID(), expires_at: new Date(Date.now() + 864e5 * 7).toISOString(),
  })
  ok('trainer creates an invitation', !e6)

  await admin.from('profiles').delete().eq('full_name', 'Grants Kid')
  const { error: e7 } = await client
    .from('profiles')
    .insert({ full_name: 'Grants Kid', managed_by: cp.id })
  ok('guardian inserts a dependent profile', !e7)

  // --- writes that must stay blocked (RPC / service-role only) ---
  const denied = async (label, p) => ok(label, !!(await p).error)
  await denied('direct bookings insert denied', trainer.from('bookings').insert({
    tenant_id: tenantId, client_id: cp.id, starts_at: new Date().toISOString(), ends_at: new Date().toISOString(),
  }))
  await denied('direct credit_ledger insert denied', trainer.from('credit_ledger').insert({
    tenant_id: tenantId, client_id: cp.id, amount: 99, type: 'manual_adjust', balance_after: 99,
  }))
  await denied('direct credit_balances update denied', trainer.from('credit_balances').update({ balance: 999 }).eq('tenant_id', tenantId))
  await denied('direct orders insert denied', trainer.from('orders').insert({
    tenant_id: tenantId, client_id: cp.id, session_count: 1, status: 'paid',
  }))
  await denied('direct notifications insert denied', trainer.from('notifications').insert({
    tenant_id: tenantId, recipient_id: cp.id, type: 'booking_approved', title: 'forged',
  }))

  // --- anon holds nothing ---
  const { data: anonRows } = await anon.from('bookings').select('id').limit(1)
  ok('anon reads no bookings', (anonRows ?? []).length === 0)
  const { error: anonIns } = await anon.from('profiles').insert({ full_name: 'anon' })
  ok('anon cannot insert a profile', !!anonIns)

  // TRUNCATE bypasses RLS, so client roles must not hold it. That is a catalog-level
  // check rather than an API one — asserted against the schema dump in verify-grants.sh.

  await admin.from('availability_blocks').delete().eq('reason', 'grants check')
  await admin.from('availability_rules').delete().eq('location_id', loc?.id)
  await admin.from('packages').delete().eq('name', 'Grants Pack')
  await admin.from('locations').delete().eq('slug', 'grants-gym')
  await admin.from('profiles').delete().eq('full_name', 'Grants Kid')
  await admin.from('invitations').delete().like('email', 'grants-%')

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => { console.error('FATAL', e); process.exit(2) })
