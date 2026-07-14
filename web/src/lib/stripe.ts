import Stripe from 'stripe'

// Lazy so the app boots without a key; API version follows the installed SDK default.
let instance: Stripe | null = null

export function getStripe(): Stripe {
  if (!instance) {
    const key = process.env.STRIPE_SECRET_KEY
    if (!key) throw new Error('STRIPE_SECRET_KEY is not set')
    instance = new Stripe(key)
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
