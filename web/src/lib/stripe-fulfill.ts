import type Stripe from 'stripe'
import type { createAdminClient } from '@/lib/supabase/admin'
import { creditDeadlineFrom, readPolicies } from '@/lib/policies'

type Admin = ReturnType<typeof createAdminClient>

// When credits from this purchase should die. Resolved at FULFILMENT rather than checkout,
// because a Checkout Session can sit unpaid for a day and the clock should start when the
// money lands. Package validity wins over the tenant default.
//
// Returns null on any lookup failure. That is deliberate: a null deadline means "never
// expires", so the worst case of a missing policy row is a client keeping credits too long,
// not losing credits they paid for.
async function purchaseDeadline(
  admin: Admin,
  tenantId: string,
  packageId: string | null,
): Promise<string | null> {
  const [{ data: tenant }, pkg] = await Promise.all([
    admin.from('tenants').select('policies').eq('id', tenantId).maybeSingle(),
    packageId
      ? admin.from('packages').select('credit_validity_days').eq('id', packageId).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  if (!tenant) return null
  return creditDeadlineFrom(
    new Date(),
    (pkg?.data?.credit_validity_days as number | null) ?? null,
    readPolicies(tenant.policies),
  )
}

// Which subscription an invoice belongs to. On API 2025-04-30.basil and later this moved
// off the invoice onto `parent.subscription_details`; the flat `invoice.subscription`
// only exists on older versions. Read the current shape first and fall back to the legacy
// one, so a version change on either side can't silently stop renewals from granting.
// When the current cycle ends. Like Invoice.subscription, this moved in
// 2025-04-30.basil: it now lives on each subscription ITEM, not the subscription. Take
// the latest item's end so a multi-item subscription reports the furthest boundary.
export function currentPeriodEndOf(sub: Stripe.Subscription): string | null {
  const ends = (sub.items?.data ?? [])
    .map((i) => (i as { current_period_end?: number }).current_period_end)
    .filter((n): n is number => typeof n === 'number')
  if (ends.length === 0) return null
  return new Date(Math.max(...ends) * 1000).toISOString()
}

export function subscriptionIdOf(invoice: Stripe.Invoice): string | null {
  const viaParent = invoice.parent?.subscription_details?.subscription
  if (typeof viaParent === 'string') return viaParent
  if (viaParent && typeof viaParent === 'object') return viaParent.id
  const legacy = (invoice as { subscription?: unknown }).subscription
  return typeof legacy === 'string' ? legacy : null
}

// A package flagged `grants_programming` promotes an in-person buyer to hybrid, which is
// what makes the Workouts tab and the template RLS open up for them. The self-serve half of
// a decision the trainer can also make by hand on the roster.
//
// PROMOTES ONLY. Cancelling or letting a package lapse does not strip programming — that is
// a relationship decision, and having the app silently take away someone's workouts because
// a card expired is the kind of thing that ends the relationship instead.
//
// Runs with the service role, whose auth.uid() is null, so profiles_guard_client_type lets
// it through; a logged-in client could not make this write themselves.
async function grantProgrammingIfPaidFor(
  admin: Admin,
  clientId: string,
  packageId: string | null,
): Promise<void> {
  if (!packageId) return
  const { data: pkg } = await admin
    .from('packages')
    .select('grants_programming')
    .eq('id', packageId)
    .maybeSingle()
  if (!pkg?.grants_programming) return

  // Only in_person needs promoting: null already reads as full access, and virtual/hybrid
  // already have it. Scoping the update by client_type also makes this idempotent.
  await admin
    .from('profiles')
    .update({ client_type: 'hybrid' })
    .eq('id', clientId)
    .eq('client_type', 'in_person')
}

// Idempotently fulfill a paid order: atomically flip pending -> paid (so only ONE
// webhook delivery wins), then grant the package's credits. Stripe retries webhooks,
// so this MUST be safe to call multiple times for the same order.
export type FulfilledOrder = {
  id: string
  tenant_id: string
  client_id: string
  package_id: string | null
  session_count: number
  amount_cents: number | null
  currency: string | null
}

export async function fulfillOrder(
  admin: Admin,
  orderId: string,
): Promise<{ granted: boolean; reason?: string; order?: FulfilledOrder }> {
  // The conditional update is the idempotency gate: a second delivery matches no
  // row (status already 'paid') and returns nothing, so credits are granted once.
  const { data: order } = await admin
    .from('orders')
    .update({ status: 'paid' })
    .eq('id', orderId)
    .eq('status', 'pending')
    .select('id, tenant_id, client_id, package_id, session_count, amount_cents, currency')
    .maybeSingle()

  if (!order) return { granted: false, reason: 'already fulfilled or not found' }

  // BEFORE the session-count check, deliberately. A programming-access product can legitimately
  // sell zero sessions, and the early return below would skip the one thing it was bought for.
  await grantProgrammingIfPaidFor(admin, order.client_id, order.package_id)

  if (!order.session_count || order.session_count <= 0) return { granted: false, reason: 'no sessions' }

  const { error } = await admin.rpc('grant_credits', {
    _tenant: order.tenant_id,
    _client: order.client_id,
    _amount: order.session_count,
    _type: 'purchase',
    _note: 'Package purchase',
    _order: order.id,
    _package: order.package_id,
    // grant_credits also pushes this onto the balance (extend-only), unless the client has
    // an active subscription, in which case nothing expires while they're paying.
    _expires_at: await purchaseDeadline(admin, order.tenant_id, order.package_id),
  })
  if (error) {
    // Roll the order back so a retry can try again rather than silently losing credits.
    await admin.from('orders').update({ status: 'pending' }).eq('id', order.id)
    return { granted: false, reason: error.message }
  }
  return { granted: true, order }
}

// Grant a subscription's per-cycle credits idempotently, keyed by the Stripe invoice
// id (recorded as a paid order so a retry is a no-op).
export async function fulfillSubscriptionCycle(
  admin: Admin,
  params: {
    tenantId: string
    clientId: string
    packageId: string | null
    subscriptionId: string | null
    sessions: number
    invoiceId: string
  },
): Promise<{ granted: boolean; reason?: string }> {
  const { tenantId, clientId, packageId, subscriptionId, sessions, invoiceId } = params
  if (sessions <= 0) return { granted: false, reason: 'no sessions' }

  // Has this invoice already been fulfilled?
  const { data: existing } = await admin
    .from('orders')
    .select('id')
    .eq('stripe_payment_intent_id', invoiceId)
    .maybeSingle()
  if (existing) return { granted: false, reason: 'invoice already processed' }

  const { data: order, error: insErr } = await admin
    .from('orders')
    .insert({
      tenant_id: tenantId,
      client_id: clientId,
      package_id: packageId,
      session_count: sessions,
      status: 'paid',
      stripe_payment_intent_id: invoiceId,
    })
    .select('id')
    .single()
  if (insErr || !order) return { granted: false, reason: insErr?.message ?? 'order insert failed' }

  const { error } = await admin.rpc('grant_credits', {
    _tenant: tenantId,
    _client: clientId,
    _amount: sessions,
    _type: 'subscription_grant',
    _note: 'Subscription renewal',
    _order: order.id,
    _subscription: subscriptionId,
    _package: packageId,
    // Null on purpose. A cycle grant means the client is paying, and _refresh_credit_deadline
    // clears the balance deadline for anyone with an active subscription — the clock only
    // starts when they stop paying (see the cancellation branch in the webhook).
    _expires_at: null,
  })
  if (error) return { granted: false, reason: error.message }
  return { granted: true }
}
