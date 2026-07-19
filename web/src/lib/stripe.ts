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

const set = (v: string | undefined): v is string => !!v && !/placeholder/i.test(v)

// Accept a restricted key (rk_) as well as a secret key (sk_). The app makes exactly one
// Stripe API call — checkout.sessions.create — so a restricted key scoped to that is the
// least-privilege choice, and Stripe recommends it over sk_. Rejecting rk_ here would
// silently downgrade the UI to "Payments coming soon" for a correctly-configured key.
const realKey = (v: string | undefined) => set(v) && (v.startsWith('sk_') || v.startsWith('rk_'))
const realWebhookSecret = (v: string | undefined) => set(v) && v.startsWith('whsec_')

// True only when BOTH the API key AND the webhook signing secret are set. We gate
// purchases on the webhook too, so a client can never pay while credit-granting is
// broken (a paid checkout with no working webhook would leave them charged, no credits).
export function isStripeConfigured(): boolean {
  return realKey(process.env.STRIPE_SECRET_KEY) && realWebhookSecret(process.env.STRIPE_WEBHOOK_SECRET)
}
