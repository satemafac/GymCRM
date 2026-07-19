import Stripe from 'stripe'

// Pin the API version explicitly rather than inheriting the SDK default. Event payload
// shapes are version-dependent (e.g. Invoice.subscription moved under parent in
// 2025-04-30.basil), so an unpinned version means an SDK bump can silently change what
// the webhook receives. Bump this deliberately, alongside the SDK.
const API_VERSION = '2026-06-24.dahlia'

// Lazy so the app boots without a key.
let instance: Stripe | null = null

export function getStripe(): Stripe {
  if (!instance) {
    const key = process.env.STRIPE_SECRET_KEY
    if (!key) throw new Error('STRIPE_SECRET_KEY is not set')
    instance = new Stripe(key, { apiVersion: API_VERSION })
  }
  return instance
}

const real = (v: string | undefined, prefix: string) =>
  !!v && !/placeholder/i.test(v) && v.startsWith(prefix)

// True only when BOTH the secret key AND the webhook signing secret are set. We gate
// purchases on the webhook too, so a client can never pay while credit-granting is
// broken (a paid checkout with no working webhook would leave them charged, no credits).
export function isStripeConfigured(): boolean {
  return real(process.env.STRIPE_SECRET_KEY, 'sk_') && real(process.env.STRIPE_WEBHOOK_SECRET, 'whsec_')
}
