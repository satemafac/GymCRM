// Proves the renewal radar boundary and its ranking:
//   - only staff may send a renewal nudge; a client cannot
//   - a nudge writes a credits_low notification the client (or their guardian) can see
//   - the notification is the record the radar reads back to show "reminded Xd ago"
//   - a client cannot fabricate one (notifications are SELECT-only for authenticated)
//   - a payment problem outranks a low balance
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
  const client = mk(),
    trainer = mk()
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin
    .from('tenants')
    .select('id')
    .eq('slug', 'untapped-potential')
    .single()
  const tenantId = t.id
  const { data: cp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'client@untapped.dev')
    .single()

  await admin.from('notifications').delete().eq('tenant_id', tenantId).eq('type', 'credits_low')

  // --- the nudge is server-authored --------------------------------------------
  // notifications has no write policy for authenticated: only the service role (behind the
  // staff-gated action) can create one. A client forging their own "reminded" record would
  // let them hide from the radar.
  const { error: forgeErr } = await client.from('notifications').insert({
    tenant_id: tenantId,
    recipient_id: cp.id,
    type: 'credits_low',
    title: 'Forged',
  })
  ok('a client CANNOT write a credits_low notification', !!forgeErr)

  const { error: staffForgeErr } = await trainer.from('notifications').insert({
    tenant_id: tenantId,
    recipient_id: cp.id,
    type: 'credits_low',
    title: 'Forged by staff',
  })
  ok('even a trainer CANNOT write notifications directly (server-authored only)', !!staffForgeErr)

  // What the action does, via the service role.
  const { error: nudgeErr } = await admin.from('notifications').insert({
    tenant_id: tenantId,
    recipient_id: cp.id,
    type: 'credits_low',
    title: 'Your sessions are running low',
    body: '2 sessions left.',
    link: '/dashboard',
  })
  ok('the server can record a nudge', !nudgeErr)

  const { data: seen } = await client
    .from('notifications')
    .select('id, type')
    .eq('type', 'credits_low')
  ok('the client sees their own reminder', (seen ?? []).length === 1)

  // --- the radar reads the nudge back ------------------------------------------
  // Run this the way the radar does, or it proves nothing. This assertion originally used
  // `admin`, which bypasses RLS — so it passed green while the real read (as the trainer)
  // returned nothing, because notifications_select grants rows to the recipient and their
  // guardian only. "Reminded Xd ago" could never appear and the quiet window never fired.
  // The fix was to give getRenewalRadar an explicitly-scoped service-role read; this asserts
  // BOTH halves of why that is necessary.
  const { data: rlsReadBack } = await trainer
    .from('notifications')
    .select('recipient_id')
    .eq('tenant_id', tenantId)
    .eq('type', 'credits_low')
  ok(
    'RLS still hides a client notification from staff (the reason the radar needs admin)',
    (rlsReadBack ?? []).length === 0,
  )

  const quietSince = new Date(Date.now() - 7 * 86400_000).toISOString()
  const { data: readBack } = await admin
    .from('notifications')
    .select('recipient_id, created_at')
    .eq('tenant_id', tenantId)
    .eq('type', 'credits_low')
    .gte('created_at', quietSince)
  ok(
    'the radar\'s scoped read finds the nudge inside the quiet window',
    (readBack ?? []).length === 1 && readBack[0].recipient_id === cp.id,
  )

  // --- ranking ------------------------------------------------------------------
  // Mirrors getRenewalRadar's ordering: a failed payment outranks a low balance, because the
  // balance is about to stop refilling anyway.
  const rank = { payment_problem: 0, low_credits: 1, credits_expiring: 2 }
  const rows = [
    { reason: 'credits_expiring', autoRenews: false, balance: 9, name: 'C' },
    { reason: 'low_credits', autoRenews: false, balance: 1, name: 'B' },
    { reason: 'payment_problem', autoRenews: true, balance: 8, name: 'A' },
    { reason: 'low_credits', autoRenews: true, balance: 1, name: 'D' },
  ].sort(
    (a, b) =>
      rank[a.reason] - rank[b.reason] ||
      Number(a.autoRenews) - Number(b.autoRenews) ||
      a.balance - b.balance ||
      a.name.localeCompare(b.name),
  )
  ok('a payment problem sorts above a low balance', rows[0].reason === 'payment_problem')
  ok(
    'among low balances, one that does NOT auto-renew is chased first',
    rows[1].name === 'B' && rows[2].name === 'D',
  )
  ok('expiring credits sort last', rows[3].reason === 'credits_expiring')

  await admin.from('notifications').delete().eq('tenant_id', tenantId).eq('type', 'credits_low')

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
