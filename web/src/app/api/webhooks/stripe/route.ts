import { NextResponse, type NextRequest } from 'next/server'
import type Stripe from 'stripe'
import { getStripe } from '@/lib/stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { provisionProgramPurchase } from '@/lib/program-fulfill'
import {
  fulfillOrder,
  fulfillSubscriptionCycle,
  subscriptionIdOf,
  currentPeriodEndOf,
} from '@/lib/stripe-fulfill'
import { creditDeadlineFrom, readPolicies } from '@/lib/policies'
import { notifyPurchase, notifySubscriptionPaymentFailed } from '@/lib/notifications'

// Stripe webhook receiver. Verifies signatures, then fulfills paid checkouts and
// subscription renewals by granting package credits (idempotently — Stripe retries).
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  const signature = request.headers.get('stripe-signature')
  // Keep these two apart: a missing signature is a bad caller, a missing secret is a
  // broken deployment. Collapsing them into one message makes a misprobed curl look
  // exactly like an unconfigured environment.
  if (!secret || secret.endsWith('placeholder')) {
    console.error('[stripe-webhook] STRIPE_WEBHOOK_SECRET is missing or a placeholder')
    return NextResponse.json({ error: 'Stripe webhook not configured' }, { status: 500 })
  }
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 })
  }

  const rawBody = await request.text()

  let event: Stripe.Event
  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, secret)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'invalid signature'
    return NextResponse.json(
      { error: `Webhook signature verification failed: ${message}` },
      { status: 400 },
    )
  }

  const admin = createAdminClient()

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session
      const meta = session.metadata ?? {}

      // A program sale: bought by a stranger, so there is no order and no client yet. The
      // whole account gets created here. Guarded by a unique stripe_session_id insert, so a
      // Stripe retry cannot mail a second sign-in link or add a second membership.
      if (meta.program_id && meta.tenant_id) {
        const buyerEmail =
          session.customer_details?.email ?? session.customer_email ?? ''
        await provisionProgramPurchase(admin, {
          tenantId: meta.tenant_id,
          programId: meta.program_id,
          stripeSessionId: session.id,
          buyerEmail,
          buyerName: session.customer_details?.name ?? null,
          amountCents: session.amount_total ?? 0,
          currency: session.currency ?? 'usd',
          siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://untapped-potential-rho.vercel.app',
        })
      }

      if (meta.order_id) {
        const result = await fulfillOrder(admin, meta.order_id) // grants the credits once
        // Only on the delivery that actually granted — Stripe retries, and the trainer
        // should not get one email per retry.
        if (result.granted && result.order) {
          await notifyPurchase({
            tenantId: result.order.tenant_id,
            clientId: result.order.client_id,
            packageId: result.order.package_id,
            sessions: result.order.session_count,
            amountCents: result.order.amount_cents,
            currency: result.order.currency,
          })
        }

        // Record the subscription so renewals can grant per-cycle credits.
        if (session.mode === 'subscription' && session.subscription && meta.tenant_id) {
          await admin.from('subscriptions').upsert(
            {
              tenant_id: meta.tenant_id,
              client_id: meta.client_id,
              package_id: meta.package_id || null,
              sessions_per_cycle: Number(meta.session_count ?? 0),
              status: 'active',
              stripe_subscription_id: String(session.subscription),
              stripe_customer_id: session.customer ? String(session.customer) : null,
            },
            { onConflict: 'stripe_subscription_id' },
          )
        }
      }
      break
    }

    case 'invoice.paid': {
      // Recurring renewal. Skip the first invoice (that cycle is granted at checkout).
      const invoice = event.data.object as Stripe.Invoice
      const subId = subscriptionIdOf(invoice)
      if (subId && invoice.billing_reason === 'subscription_cycle') {
        const { data: sub } = await admin
          .from('subscriptions')
          .select('tenant_id, client_id, package_id, sessions_per_cycle, id')
          .eq('stripe_subscription_id', subId)
          .maybeSingle()
        if (sub) {
          const renewed = await fulfillSubscriptionCycle(admin, {
            tenantId: sub.tenant_id,
            clientId: sub.client_id,
            packageId: sub.package_id,
            subscriptionId: sub.id,
            sessions: sub.sessions_per_cycle,
            invoiceId: invoice.id as string,
          })
          // Same one-notification-per-grant rule as one-off purchases: only the delivery
          // that actually granted credits announces itself.
          if (renewed.granted) {
            await notifyPurchase({
              tenantId: sub.tenant_id,
              clientId: sub.client_id,
              packageId: sub.package_id,
              sessions: sub.sessions_per_cycle,
              amountCents: invoice.amount_paid ?? null,
              currency: invoice.currency ?? null,
              renewal: true,
            })
          }
        }
      }
      break
    }

    // A renewal charge failed. Stripe will retry on its own schedule; we surface it so
    // the client can fix their card before credits quietly stop arriving.
    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice
      const subId = subscriptionIdOf(invoice)
      if (subId) {
        const { data: sub } = await admin
          .from('subscriptions')
          .select('tenant_id, client_id')
          .eq('stripe_subscription_id', subId)
          .maybeSingle()
        if (sub) {
          await admin
            .from('subscriptions')
            .update({ status: 'past_due' })
            .eq('stripe_subscription_id', subId)
          await notifySubscriptionPaymentFailed({
            tenantId: sub.tenant_id,
            clientId: sub.client_id,
          })
        }
      }
      break
    }

    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription
      const status = event.type === 'customer.subscription.deleted' ? 'canceled' : sub.status
      const mapped =
        status === 'active' || status === 'trialing'
          ? 'active'
          : status === 'past_due'
            ? 'past_due'
            : status === 'paused'
              ? 'paused'
              : 'canceled'
      const { data: row } = await admin
        .from('subscriptions')
        .update({
          status: mapped,
          current_period_end: currentPeriodEndOf(sub),
          stripe_customer_id: sub.customer ? String(sub.customer) : null,
        })
        .eq('stripe_subscription_id', sub.id)
        .select('tenant_id, client_id')
        .maybeSingle()

      // The subscription ended, so the credit clock starts. A FRESH window from today rather
      // than from whenever each credit was granted: a two-year member should not lose
      // everything the moment they stop paying, which is what a grant-dated clock would do.
      //
      // set_credit_deadline hard-sets rather than extends. A status change that leaves them
      // active needs nothing here — the next grant clears the deadline through the normal
      // path.
      if (row && mapped === 'canceled') {
        // A second, still-live plan means they are still paying; leave the deadline alone.
        const { count: stillPaying } = await admin
          .from('subscriptions')
          .select('id', { count: 'exact', head: true })
          .eq('tenant_id', row.tenant_id)
          .eq('client_id', row.client_id)
          .in('status', ['active', 'past_due', 'paused'])
        if (!stillPaying) {
          const { data: tenant } = await admin
            .from('tenants')
            .select('policies')
            .eq('id', row.tenant_id)
            .maybeSingle()
          await admin.rpc('set_credit_deadline', {
            _tenant: row.tenant_id,
            _client: row.client_id,
            _deadline: creditDeadlineFrom(new Date(), null, readPolicies(tenant?.policies)),
          })
        }
      }
      break
    }

    default:
      break
  }

  return NextResponse.json({ received: true })
}
