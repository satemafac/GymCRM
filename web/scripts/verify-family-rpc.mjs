// FA4: the add_dependent RPC (one call = profile + tenant enrollment) and the
// manages_client gate that guards the admin-client order insert in startCheckout.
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
  const guardian = mk(), trainer = mk(), outsider = mk()
  await guardian.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const { data: gp } = await admin.from('profiles').select('id').eq('email', 'client@untapped.dev').single()
  const guardianId = gp.id

  for (const n of ['Kid One (fa4)', 'Kid Two (fa4)', 'Staff Added (fa4)', '   '])
    await admin.from('profiles').delete().eq('full_name', n.trim())

  // 1. Guardian adds their own dependent in ONE call
  const { data: kid1, error: e1 } = await guardian.rpc('add_dependent', {
    _tenant: tenantId, _full_name: 'Kid One (fa4)',
  })
  ok('guardian can add a dependent via add_dependent', !e1 && !!kid1)

  const { data: prof } = await admin.from('profiles').select('id, auth_user_id, managed_by').eq('id', kid1).single()
  ok('dependent has no login and is managed by the guardian',
    prof?.auth_user_id === null && prof?.managed_by === guardianId)

  const { data: mem } = await admin.from('tenant_members')
    .select('role, status').eq('tenant_id', tenantId).eq('user_id', kid1).single()
  ok('dependent is enrolled as an active client of the tenant',
    mem?.role === 'client' && mem?.status === 'active')

  // 2. A second dependent is fully independent of the first
  const { data: kid2 } = await guardian.rpc('add_dependent', { _tenant: tenantId, _full_name: 'Kid Two (fa4)' })
  ok('guardian can add a SECOND dependent', !!kid2 && kid2 !== kid1)

  await admin.rpc('grant_credits', { _tenant: tenantId, _client: kid1, _amount: 4, _note: 'fa4' })
  const bal = async (c) => (await admin.from('credit_balances').select('balance')
    .eq('tenant_id', tenantId).eq('client_id', c).maybeSingle()).data?.balance ?? 0
  ok('credits land on kid one only', (await bal(kid1)) === 4 && (await bal(kid2)) === 0)

  // 3. Empty name is rejected
  const { error: eBlank } = await guardian.rpc('add_dependent', { _tenant: tenantId, _full_name: '   ' })
  ok('blank name is rejected', !!eBlank)

  // 4. Staff may add a dependent on a client's behalf
  const { data: staffKid, error: eStaff } = await trainer.rpc('add_dependent', {
    _tenant: tenantId, _full_name: 'Staff Added (fa4)', _guardian: guardianId,
  })
  ok('trainer can add a dependent for a client', !eStaff && !!staffKid)

  // 5. A client CANNOT attach a dependent to someone else's account
  const { data: tp } = await admin.from('profiles').select('id').eq('email', 'trainer@untapped.dev').single()
  const { error: eForge } = await guardian.rpc('add_dependent', {
    _tenant: tenantId, _full_name: 'Forged (fa4)', _guardian: tp.id,
  })
  ok('client cannot add a dependent under another persons account', !!eForge)

  // 6. manages_client — the gate startCheckout uses before the admin order insert
  const { data: mSelf } = await guardian.rpc('manages_client', { _client: guardianId })
  const { data: mKid } = await guardian.rpc('manages_client', { _client: kid1 })
  const { data: mOther } = await guardian.rpc('manages_client', { _client: tp.id })
  ok('manages_client: self = true', mSelf === true)
  ok('manages_client: own dependent = true', mKid === true)
  ok('manages_client: unrelated client = false', mOther === false)

  // 7. Anonymous callers get nothing
  const { data: mAnon, error: eAnon } = await outsider.rpc('manages_client', { _client: kid1 })
  ok('manages_client: signed-out = false/denied', eAnon != null || mAnon === false)

  const { error: eAnonAdd } = await outsider.rpc('add_dependent', { _tenant: tenantId, _full_name: 'Anon (fa4)' })
  ok('add_dependent: signed-out is denied', !!eAnonAdd)

  // cleanup — leave the dev roster as we found it
  for (const id of [kid1, kid2, staffKid].filter(Boolean)) {
    await admin.from('credit_ledger').delete().eq('client_id', id)
    await admin.from('credit_balances').delete().eq('client_id', id)
    await admin.from('tenant_members').delete().eq('user_id', id)
    await admin.from('profiles').delete().eq('id', id)
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run()
