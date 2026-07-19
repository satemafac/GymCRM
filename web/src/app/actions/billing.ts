'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { getOrigin } from '@/lib/origin'
import { getStripe, isStripeConfigured } from '@/lib/stripe'

export type ActionState = { error?: string; ok?: string } | undefined

// Open Stripe's hosted billing portal so a client can change their card, download
// invoices or cancel. Stripe owns that UI; our webhooks (customer.subscription.updated /
// deleted) keep the local subscriptions row in step with whatever they do there.
export async function openBillingPortal(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }
  if (!isStripeConfigured()) return { error: "Payments aren't set up yet — ask your trainer." }

  const subscriptionId = formData.get('subscriptionId')
  if (typeof subscriptionId !== 'string' || !subscriptionId) return { error: 'Missing subscription.' }

  const supabase = await createClient()
  const { data: sub } = await supabase
    .from('subscriptions')
    .select('stripe_customer_id, tenant_id, client_id')
    .eq('id', subscriptionId)
    .maybeSingle()
  if (!sub || sub.tenant_id !== ctx.active.tenant_id) return { error: 'Subscription not found.' }

  // RLS visibility is NOT authorization here: subscriptions_select also grants staff read
  // access so trainers can see status. The portal can change cards and cancel, so it is
  // limited to the subscriber themselves (or the guardian who manages them).
  const { data: manages } = await supabase.rpc('manages_client', { _client: sub.client_id })
  if (manages !== true) return { error: 'Only the subscriber can manage their billing.' }
  if (!sub.stripe_customer_id) {
    return { error: 'This subscription has no billing profile yet — try again after the first renewal.' }
  }

  const origin = await getOrigin()
  let url: string
  try {
    const session = await getStripe().billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${origin}/dashboard`,
    })
    url = session.url
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Stripe error'
    // The portal needs a one-time configuration in the Stripe Dashboard; say so plainly
    // rather than surfacing Stripe's raw copy.
    return {
      error: /configuration/i.test(message)
        ? 'The billing portal is not configured in Stripe yet.'
        : message,
    }
  }

  redirect(url)
}
