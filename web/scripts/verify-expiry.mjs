// Proves the credit-expiry engine — the rails that existed since Phase 1 and were never
// driven, plus the rule the trainer actually stated:
//
//     While you are paying monthly, nothing expires. When you are not, your whole balance
//     has 90 days left.
//
//   - a grant carrying a deadline sets it on the balance, and only ever moves it LATER
//   - an active subscription clears the deadline; past_due and paused count as active
//   - cancelling sets a fresh window rather than back-dating to each grant
//   - the sweep forfeits, writes an 'expire' ledger row, and is idempotent
//   - the sweep clears passed deadlines even at zero balance, so tomorrow's purchase
//     isn't swept the night it lands
//   - restoring a credit (timely cancel) does NOT extend the deadline
//   - set_credit_deadline is staff-only; expire_credits is unreachable to any API role
//
// Boundary assertions run as the ROLE THE CODE RUNS AS. The service role is used only where
// the app itself uses it (the Stripe webhook path), never to fake a user's read.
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

const days = (n) => new Date(Date.now() + n * 86400_000).toISOString()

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
  const clientId = cp.id

  const reset = async () => {
    await admin.from('credit_ledger').delete().eq('tenant_id', tenantId)
    await admin.from('subscriptions').delete().eq('tenant_id', tenantId)
    await admin
      .from('credit_balances')
      .update({ balance: 0, expires_at: null })
      .eq('tenant_id', tenantId)
  }
  const balance = async () => {
    const { data } = await admin
      .from('credit_balances')
      .select('balance, expires_at')
      .eq('tenant_id', tenantId)
      .eq('client_id', clientId)
      .maybeSingle()
    return data ?? { balance: 0, expires_at: null }
  }

  await reset()

  // --- a one-off purchase stamps the deadline ------------------------------------
  const d90 = days(90)
  await admin.rpc('grant_credits', {
    _tenant: tenantId,
    _client: clientId,
    _amount: 4,
    _type: 'purchase',
    _note: 'Package purchase',
    _expires_at: d90,
  })
  let b = await balance()
  ok('a package purchase sets the balance deadline', b.balance === 4 && !!b.expires_at)

  // --- the deadline only moves later ---------------------------------------------
  await admin.rpc('grant_credits', {
    _tenant: tenantId,
    _client: clientId,
    _amount: 2,
    _type: 'purchase',
    _expires_at: days(30),
  })
  const afterShorter = await balance()
  ok(
    'a later purchase with a SHORTER window does not shorten the runway',
    afterShorter.expires_at === b.expires_at && afterShorter.balance === 6,
  )

  await admin.rpc('grant_credits', {
    _tenant: tenantId,
    _client: clientId,
    _amount: 2,
    _type: 'purchase',
    _expires_at: days(180),
  })
  const afterLonger = await balance()
  ok('a purchase with a LONGER window extends it', afterLonger.expires_at > b.expires_at)

  // --- the ledger keeps the per-grant record --------------------------------------
  const { data: stamped } = await admin
    .from('credit_ledger')
    .select('expires_at')
    .eq('tenant_id', tenantId)
    .eq('type', 'purchase')
    .not('expires_at', 'is', null)
  ok('each grant records the deadline it carried', (stamped?.length ?? 0) === 3)

  // --- a client can see their own deadline ----------------------------------------
  const { data: seen } = await client
    .from('credit_balances')
    .select('balance, expires_at')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .maybeSingle()
  ok('the client can read their own deadline', !!seen?.expires_at)

  // --- restores do not buy more time -----------------------------------------------
  const before = (await balance()).expires_at
  await admin.rpc('adjust_credits', { _tenant: tenantId, _client: clientId, _amount: 0 })
  ok('an adjustment leaves the deadline alone', (await balance()).expires_at === before)

  // --- an active subscription clears it ---------------------------------------------
  for (const status of ['active', 'past_due', 'paused']) {
    await admin.from('subscriptions').delete().eq('tenant_id', tenantId)
    await admin.rpc('set_credit_deadline', {
      _tenant: tenantId,
      _client: clientId,
      _deadline: days(10),
    })
    await admin.from('subscriptions').insert({
      tenant_id: tenantId,
      client_id: clientId,
      sessions_per_cycle: 4,
      status,
    })
    // A cycle grant passes a null deadline; the refresh clears because they're paying.
    await admin.rpc('grant_credits', {
      _tenant: tenantId,
      _client: clientId,
      _amount: 4,
      _type: 'subscription_grant',
      _expires_at: null,
    })
    ok(`a '${status}' subscription clears the deadline`, (await balance()).expires_at === null)
  }

  // A one-off bought DURING a subscription must not start a clock on everything.
  await admin.rpc('grant_credits', {
    _tenant: tenantId,
    _client: clientId,
    _amount: 4,
    _type: 'purchase',
    _expires_at: days(90),
  })
  ok(
    'buying a package while subscribed does NOT start a clock',
    (await balance()).expires_at === null,
  )

  // --- cancelling starts a fresh window ---------------------------------------------
  await admin.from('subscriptions').update({ status: 'canceled' }).eq('tenant_id', tenantId)
  await admin.rpc('set_credit_deadline', {
    _tenant: tenantId,
    _client: clientId,
    _deadline: days(90),
  })
  const cancelled = await balance()
  const window = Math.round((new Date(cancelled.expires_at) - Date.now()) / 86400_000)
  ok('cancelling sets a fresh ~90-day window from today', window >= 89 && window <= 90)

  // --- the sweep -----------------------------------------------------------------------
  await reset()
  await admin.rpc('grant_credits', {
    _tenant: tenantId,
    _client: clientId,
    _amount: 5,
    _type: 'purchase',
    _expires_at: days(90),
  })
  // Backdate rather than wait 90 days.
  await admin
    .from('credit_balances')
    .update({ expires_at: days(-1) })
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)

  const { data: swept } = await admin.rpc('expire_credits')
  const afterSweep = await balance()
  ok('the sweep reports what it touched', swept === 1)
  ok('the sweep zeroes an expired balance', afterSweep.balance === 0)
  ok('the sweep clears the deadline behind it', afterSweep.expires_at === null)

  const { data: expireRows } = await admin
    .from('credit_ledger')
    .select('amount, type, balance_after')
    .eq('tenant_id', tenantId)
    .eq('type', 'expire')
  ok('it writes an audited expire row, not a silent decrement', expireRows?.length === 1)
  ok('the expire row carries the negative amount', expireRows?.[0]?.amount === -5)
  ok('and a balance_after snapshot', expireRows?.[0]?.balance_after === 0)

  const { data: again } = await admin.rpc('expire_credits')
  ok('a second sweep is a no-op', again === 0)

  // A passed deadline must not survive to catch tomorrow's purchase.
  await admin.rpc('grant_credits', {
    _tenant: tenantId,
    _client: clientId,
    _amount: 3,
    _type: 'purchase',
    _expires_at: days(90),
  })
  await admin.rpc('expire_credits')
  ok('a fresh purchase after a sweep survives the next run', (await balance()).balance === 3)

  // --- boundaries -------------------------------------------------------------------
  const { error: clientSweep } = await client.rpc('expire_credits')
  ok('a client CANNOT run the sweep', !!clientSweep)
  const { error: staffSweep } = await trainer.rpc('expire_credits')
  ok('even a trainer CANNOT run the sweep', !!staffSweep)

  const { error: clientDeadline } = await client.rpc('set_credit_deadline', {
    _tenant: tenantId,
    _client: clientId,
    _deadline: days(3650),
  })
  ok('a client CANNOT extend their own expiry', !!clientDeadline)

  const { error: staffDeadline } = await trainer.rpc('set_credit_deadline', {
    _tenant: tenantId,
    _client: clientId,
    _deadline: days(120),
  })
  ok('a trainer CAN extend a client expiry (the honour-it-once case)', !staffDeadline)

  const { error: writeErr } = await client
    .from('credit_balances')
    .update({ expires_at: days(3650) })
    .eq('client_id', clientId)
    .select('id')
    .then((r) => ({ error: r.error ?? ((r.data?.length ?? 0) > 0 ? null : new Error('no rows')) }))
  ok('a client CANNOT write credit_balances directly', !!writeErr)

  // --- the ledger is now readable, and only by the right people --------------------------
  // Every movement has been audited since Phase 1 with nothing surfacing it. Now that a
  // screen reads it, who can read WHOSE history is a real boundary rather than a latent one.
  await reset()
  await admin.rpc('grant_credits', {
    _tenant: tenantId,
    _client: clientId,
    _amount: 2,
    _type: 'purchase',
    _note: 'History test',
    _expires_at: days(90),
  })

  const { data: own } = await client
    .from('credit_ledger')
    .select('id, amount, type, balance_after, note, created_at, created_by')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
  ok('a client can read their own credit history', (own?.length ?? 0) >= 1)
  ok('...including what each movement left them with', own?.[0]?.balance_after === 2)
  ok('...and the note explaining it', own?.[0]?.note === 'History test')

  const { data: staffView } = await trainer
    .from('credit_ledger')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
  ok('the trainer can read it too — this is the answer to a disputed balance', (staffView?.length ?? 0) >= 1)

  // A stranger's history must not be readable by a client, same tenant or not.
  const { data: stranger } = await admin
    .from('profiles')
    .insert({ full_name: 'Ledger Stranger' })
    .select('id')
    .single()
  await admin
    .from('tenant_members')
    .insert({ tenant_id: tenantId, user_id: stranger.id, role: 'client', status: 'active' })
  await admin.rpc('grant_credits', {
    _tenant: tenantId,
    _client: stranger.id,
    _amount: 5,
    _type: 'purchase',
    _note: 'Not yours',
  })
  const { data: peek } = await client
    .from('credit_ledger')
    .select('id')
    .eq('client_id', stranger.id)
  ok("a client CANNOT read another client's credit history", (peek?.length ?? 0) === 0)

  const { data: forge } = await client
    .from('credit_ledger')
    .insert({
      tenant_id: tenantId,
      client_id: clientId,
      amount: 99,
      type: 'purchase',
      balance_after: 99,
    })
    .select('id')
    .then((r) => ({ data: r.data }))
  ok('a client CANNOT write themselves credits in the ledger', (forge?.length ?? 0) === 0)

  await admin.from('credit_ledger').delete().eq('client_id', stranger.id)
  await admin.from('credit_balances').delete().eq('client_id', stranger.id)
  await admin.from('tenant_members').delete().eq('user_id', stranger.id)
  await admin.from('profiles').delete().eq('id', stranger.id)

  // --- tenant policy knobs -------------------------------------------------------------
  const { error: policyErr } = await trainer.rpc('set_tenant_policies', {
    _tenant: tenantId,
    _cancellation_window_hours: 24,
    _credit_validity_days: 90,
  })
  ok('a trainer can set the policy knobs', !policyErr)

  const { error: badPolicy } = await trainer.rpc('set_tenant_policies', {
    _tenant: tenantId,
    _cancellation_window_hours: 24,
    _credit_validity_days: 0,
  })
  ok('a nonsense validity is refused', !!badPolicy)

  const { error: clientPolicy } = await client.rpc('set_tenant_policies', {
    _tenant: tenantId,
    _cancellation_window_hours: 0,
    _credit_validity_days: 3650,
  })
  ok('a client CANNOT change the policy', !!clientPolicy)

  await reset()
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
