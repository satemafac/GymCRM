'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSessionContext } from '@/lib/auth-context'
import { getOrigin } from '@/lib/origin'
import { getStripe, isStripeConfigured } from '@/lib/stripe'
import { purchasablePackage } from '@/lib/package-offers'

export type ActionState = { error?: string; ok?: string } | undefined

// Client buys a package. Creates a pending order (service-role — orders are RPC/
// service-write only), opens a Stripe Checkout Session, and redirects to it. The
// webhook grants the credits on checkout.session.completed (see stripe-fulfill.ts).
export async function startCheckout(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active) return { error: 'You are not part of a workspace yet.' }
  if (!isStripeConfigured()) return { error: "Payments aren't set up yet — ask your trainer." }

  const packageId = formData.get('packageId')
  if (typeof packageId !== 'string' || !packageId) return { error: 'Pick a package.' }

  // Buy for yourself or a dependent you manage. The order is inserted with the ADMIN
  // client (which bypasses RLS), so authorization must be checked explicitly here.
  const supabase = await createClient()
  const rawClient = formData.get('clientId')
  const target = typeof rawClient === 'string' && rawClient ? rawClient : ctx.profileId
  if (target !== ctx.profileId) {
    const { data: manages } = await supabase.rpc('manages_client', { _client: target })
    if (manages !== true) return { error: 'You cannot buy for that client.' }
  }

  // In the shop, or sent to this client by their trainer (O22) — a hidden package is sold one
  // to one. Read as the buyer, under RLS: the package must be in their workspace.
  const gate = await purchasablePackage(supabase, { packageId, tenantId: ctx.active.tenant_id, targetClientId: target })
  if ('error' in gate) return { error: gate.error }
  const pkg = gate.pkg

  const admin = createAdminClient()
  const { data: order, error: orderErr } = await admin
    .from('orders')
    .insert({
      tenant_id: pkg.tenant_id,
      client_id: target,
      package_id: pkg.id,
      session_count: pkg.session_count,
      amount_cents: pkg.price_cents,
      currency: pkg.currency,
      status: 'pending',
    })
    .select('id')
    .single()
  if (orderErr || !order) return { error: 'Could not start checkout.' }

  const origin = await getOrigin()
  const isSub = pkg.kind === 'subscription'
  let url: string | null = null
  try {
    const session = await getStripe().checkout.sessions.create({
      mode: isSub ? 'subscription' : 'payment',
      client_reference_id: target,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: pkg.currency,
            product_data: { name: pkg.name },
            unit_amount: pkg.price_cents,
            ...(isSub
              ? { recurring: { interval: (pkg.interval as 'week' | 'month') ?? 'month' } }
              : {}),
          },
        },
      ],
      metadata: {
        order_id: order.id,
        tenant_id: pkg.tenant_id,
        client_id: target,
        package_id: pkg.id,
        session_count: String(pkg.session_count),
        kind: pkg.kind,
      },
      success_url: `${origin}/dashboard?checkout=success`,
      cancel_url: `${origin}/dashboard?checkout=cancelled`,
    })
    url = session.url
    await admin.from('orders').update({ stripe_checkout_session_id: session.id }).eq('id', order.id)
  } catch (e) {
    await admin.from('orders').update({ status: 'failed' }).eq('id', order.id)
    return { error: e instanceof Error ? e.message : 'Stripe error' }
  }

  if (!url) return { error: 'Could not open checkout.' }
  redirect(url)
}
