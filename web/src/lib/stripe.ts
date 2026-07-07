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
