// Proves family/sub-accounts: a guardian manages a login-less dependent whose
// schedule + credits are fully separate, and cannot act for anyone else.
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
const bal = async (tenantId, clientId) => {
  const { data } = await admin.from('credit_balances').select('balance').eq('tenant_id', tenantId).eq('client_id', clientId).maybeSingle()
  return data?.balance ?? 0
}

async function run() {
  const guardian = mk(), trainer = mk()
  await guardian.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const { data: gp } = await admin.from('profiles').select('id').eq('email', 'client@untapped.dev').single()
  const { data: tp } = await admin.from('profiles').select('id').eq('email', 'trainer@untapped.dev').single()
  const guardianId = gp.id, trainerId = tp.id

  // clean prior runs
  await admin.from('profiles').delete().eq('full_name', 'Maya (dependent)')

  // 1. Guardian creates a LOGIN-LESS dependent (RLS: auth_user_id null + managed_by = me)
  const { data: dep, error: depErr } = await guardian
    .from('profiles')
    .insert({ full_name: 'Maya (dependent)', managed_by: guardianId })
    .select('id, auth_user_id, managed_by')
    .single()
  ok('guardian can create a login-less dependent profile', !depErr && !!dep?.id)
  if (!dep) { console.log('fatal:', depErr?.message); process.exit(1) }
  ok('dependent has no login and is linked to the guardian', dep.auth_user_id === null && dep.managed_by === guardianId)
  const depId = dep.id

  // 2. Enroll the dependent as a client of the tenant (trainer does this in the UI)
  await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: depId, role: 'client', status: 'active' })

  // 3. Trainer grants credits separately to guardian and dependent. The guardian's
  // balance is a delta from whatever they already had, so this stays re-runnable.
  const gStart = await bal(tenantId, guardianId)
  await trainer.rpc('adjust_credits', { _tenant: tenantId, _client: guardianId, _amount: 2, _note: 'parent' })
  await trainer.rpc('adjust_credits', { _tenant: tenantId, _client: depId, _amount: 3, _note: 'kid' })
  ok('separate starting balances (guardian +2, dependent 3)', (await bal(tenantId, guardianId)) === gStart + 2 && (await bal(tenantId, depId)) === 3)

  // 4. Guardian books ON BEHALF OF the dependent
  const s = new Date(Date.now() + 3 * 864e5).toISOString()
  const e = new Date(Date.now() + 3 * 864e5 + 36e5).toISOString()
  const { data: bk, error: bkErr } = await guardian.rpc('request_booking', {
    _tenant: tenantId, _location: null, _trainer: trainerId,
    _starts_at: s, _ends_at: e, _note: 'kid session', _client: depId,
  })
  const booking = Array.isArray(bk) ? bk[0] : bk
  ok('guardian can book for their dependent', !bkErr && booking?.status === 'requested')
  ok('booking is owned by the DEPENDENT, not the guardian', booking?.client_id === depId)

  // 5. Credits came out of the dependent only
  ok('dependent credit deducted (3 -> 2)', (await bal(tenantId, depId)) === 2)
  ok('guardian credits untouched', (await bal(tenantId, guardianId)) === gStart + 2)

  // 6. Guardian can SEE the dependent's booking + balance through RLS
  const { data: seen } = await guardian.from('bookings').select('id, client_id').eq('client_id', depId)
  ok('guardian can read the dependent booking (RLS)', (seen ?? []).some((b) => b.id === booking.id))
  const { data: seenBal } = await guardian.from('credit_balances').select('balance').eq('tenant_id', tenantId).eq('client_id', depId).maybeSingle()
  ok('guardian can read the dependent balance (RLS)', seenBal?.balance === 2)

  // 7. SECURITY: guardian cannot act for someone they do not manage
  const { error: hijack } = await guardian.rpc('request_booking', {
    _tenant: tenantId, _location: null, _trainer: trainerId,
    _starts_at: new Date(Date.now() + 9 * 864e5).toISOString(),
    _ends_at: new Date(Date.now() + 9 * 864e5 + 36e5).toISOString(),
    _note: 'hijack', _client: trainerId,
  })
  ok('guardian CANNOT book for a client they do not manage', !!hijack)

  // 8. Upgrade path: attaching a login later keeps the same profile id (history intact)
  const { data: upgraded } = await admin.from('profiles').update({ email: 'maya@example.test' }).eq('id', depId).select('id').single()
  ok('dependent profile id is stable for a future login upgrade', upgraded.id === depId)

  // cleanup — hand the guardian's test credits back so reruns start where they began
  await trainer.rpc('adjust_credits', { _tenant: tenantId, _client: guardianId, _amount: -2, _note: 'test cleanup' })
  await admin.from('bookings').delete().eq('client_id', depId)
  await admin.from('credit_ledger').delete().eq('client_id', depId)
  await admin.from('credit_balances').delete().eq('client_id', depId)
  await admin.from('tenant_members').delete().eq('user_id', depId)
  await admin.from('profiles').delete().eq('id', depId)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => { console.error('FATAL', e); process.exit(2) })
