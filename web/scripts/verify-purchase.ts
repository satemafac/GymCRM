// Proves the paid-order path: credits are granted exactly once across Stripe's
// retries, and the trainer notification fires only on the delivery that granted.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import {
  fulfillOrder,
  fulfillSubscriptionCycle,
  subscriptionIdOf,
  currentPeriodEndOf,
} from '../src/lib/stripe-fulfill'

config({ path: '.env.local' })

const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
})

let pass = 0
let fail = 0
const ok = (l: string, c: boolean) => {
  if (c) pass++
  else fail++
  console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`)
}

const balance = async (tenant: string, client: string) => {
  const { data } = await admin
    .from('credit_balances')
    .select('balance')
    .eq('tenant_id', tenant)
    .eq('client_id', client)
    .maybeSingle()
  return data?.balance ?? 0
}

async function run() {
  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const { data: c } = await admin.from('profiles').select('id').eq('email', 'client@untapped.dev').single()
  const tenantId = t!.id as string
  const clientId = c!.id as string

  await admin.from('packages').delete().eq('name', 'Purchase Test Pack')
  const { data: pkg } = await admin
    .from('packages')
    .insert({
      tenant_id: tenantId,
      name: 'Purchase Test Pack',
      kind: 'package',
      session_count: 10,
      price_cents: 50000,
      currency: 'usd',
      is_active: true,
    })
    .select('id')
    .single()

  const { data: order } = await admin
    .from('orders')
    .insert({
      tenant_id: tenantId,
      client_id: clientId,
      package_id: pkg!.id,
      session_count: 10,
      amount_cents: 50000,
      currency: 'usd',
      status: 'pending',
    })
    .select('id')
    .single()

  const before = await balance(tenantId, clientId)

  // First webhook delivery
  const first = await fulfillOrder(admin as never, order!.id)
  ok('first delivery grants credits', first.granted === true)
  ok('returns the order so the webhook can notify', first.order?.id === order!.id)
  ok('order carries amount + currency for the email', first.order?.amount_cents === 50000 && first.order?.currency === 'usd')
  ok(`balance rose by 10 (${before} -> ${before + 10})`, (await balance(tenantId, clientId)) === before + 10)

  const { data: led } = await admin
    .from('credit_ledger')
    .select('amount, type')
    .eq('order_id', order!.id)
  ok('one purchase ledger row of +10', led?.length === 1 && led[0].amount === 10 && led[0].type === 'purchase')

  const { data: o2 } = await admin.from('orders').select('status').eq('id', order!.id).single()
  ok('order marked paid', o2?.status === 'paid')

  // Stripe retries the same event
  const second = await fulfillOrder(admin as never, order!.id)
  ok('retry does NOT grant again', second.granted === false)
  ok('retry returns no order, so no duplicate trainer email', second.order === undefined)
  ok('balance unchanged after retry', (await balance(tenantId, clientId)) === before + 10)

  // Renewal routing. The old code read a flat `invoice.subscription`, which the current
  // API version does not send — renewals silently granted nothing. Cover both shapes.
  type Inv = Parameters<typeof subscriptionIdOf>[0]
  ok(
    'current API shape: reads parent.subscription_details.subscription',
    subscriptionIdOf({ parent: { subscription_details: { subscription: 'sub_new' } } } as Inv) === 'sub_new',
  )
  ok(
    'expanded object form resolves to its id',
    subscriptionIdOf({ parent: { subscription_details: { subscription: { id: 'sub_exp' } } } } as Inv) === 'sub_exp',
  )
  ok(
    'legacy flat invoice.subscription still works',
    subscriptionIdOf({ subscription: 'sub_old' } as unknown as Inv) === 'sub_old',
  )
  ok('one-off invoice (no subscription) yields null', subscriptionIdOf({ parent: null } as Inv) === null)

  // current_period_end moved onto subscription ITEMS in the same API change. Take the
  // furthest item boundary; a subscription with no items has no known end.
  type Sub = Parameters<typeof currentPeriodEndOf>[0]
  const iso = currentPeriodEndOf({
    items: { data: [{ current_period_end: 1800000000 }, { current_period_end: 1900000000 }] },
  } as unknown as Sub)
  ok('period end reads the latest subscription item', iso === new Date(1900000000 * 1000).toISOString())
  ok('no items yields null', currentPeriodEndOf({ items: { data: [] } } as unknown as Sub) === null)

  // Renewal cycles are idempotent per Stripe invoice id, so a retried invoice.paid
  // cannot grant a second month of credits.
  const invoiceId = `in_test_${order!.id.slice(0, 8)}`
  await admin.from('orders').delete().eq('stripe_payment_intent_id', invoiceId)
  const beforeCycle = await balance(tenantId, clientId)
  const cycle1 = await fulfillSubscriptionCycle(admin as never, {
    tenantId,
    clientId,
    packageId: pkg!.id,
    subscriptionId: null,
    sessions: 4,
    invoiceId,
  })
  ok('first renewal grants the cycle', cycle1.granted === true)
  ok('renewal credits landed (+4)', (await balance(tenantId, clientId)) === beforeCycle + 4)

  const cycle2 = await fulfillSubscriptionCycle(admin as never, {
    tenantId,
    clientId,
    packageId: pkg!.id,
    subscriptionId: null,
    sessions: 4,
    invoiceId,
  })
  ok('same invoice does NOT grant twice', cycle2.granted === false)
  ok('balance unchanged after replayed invoice', (await balance(tenantId, clientId)) === beforeCycle + 4)

  const { data: cycleOrders } = await admin
    .from('orders')
    .select('id')
    .eq('stripe_payment_intent_id', invoiceId)
  ok('exactly one order recorded for the invoice', (cycleOrders ?? []).length === 1)

  // undo the renewal credits before the shared cleanup restores the starting balance
  for (const o of cycleOrders ?? []) await admin.from('credit_ledger').delete().eq('order_id', o.id)
  await admin.from('orders').delete().eq('stripe_payment_intent_id', invoiceId)

  // cleanup
  await admin.from('credit_ledger').delete().eq('order_id', order!.id)
  await admin.from('orders').delete().eq('id', order!.id)
  await admin.from('packages').delete().eq('id', pkg!.id)
  // Restore the balance directly. adjust_credits() authorizes on has_tenant_role(), and
  // the service-role client has no auth.uid(), so calling it here fails and would leave
  // the granted credits behind on every run.
  await admin
    .from('credit_balances')
    .update({ balance: before })
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
  ok('cleanup restored the starting balance', (await balance(tenantId, clientId)) === before)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
