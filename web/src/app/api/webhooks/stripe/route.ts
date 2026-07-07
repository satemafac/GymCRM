import { NextResponse, type NextRequest } from 'next/server'
import type Stripe from 'stripe'
import { getStripe } from '@/lib/stripe'

// Stripe webhook receiver. Phase 0 verifies signatures and acknowledges events;
// Phase 1 handles checkout/subscription events to grant package credits.
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  const signature = request.headers.get('stripe-signature')
  if (!secret || secret.endsWith('placeholder') || !signature) {
    return NextResponse.json({ error: 'Stripe webhook not configured' }, { status: 400 })
  }

  const rawBody = await request.text()

  let event: Stripe.Event
  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, secret)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'invalid signature'
    return NextResponse.json({ error: `Webhook signature verification failed: ${message}` }, { status: 400 })
  }

  switch (event.type) {
    case 'checkout.session.completed':
      // Phase 1: grant package credits / activate a subscription for the tenant.
      break
    case 'invoice.paid':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      // Phase 1: reconcile subscription-driven credit batches.
      break
    default:
      break
  }

  return NextResponse.json({ received: true })
}
