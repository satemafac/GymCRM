'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getOrigin } from '@/lib/origin'
import { getStripe, isStripeConfigured } from '@/lib/stripe'

// Buying a program. THE ONLY ACTION IN THIS APP THAT RUNS WITH NO SESSION.
//
// There is deliberately no auth gate: the buyer is a stranger who found the link on TikTok,
// and requiring an account before payment is the funnel this feature exists to remove.
//
// What replaces the gate is that NOTHING here is trusted from the caller except a program id,
// and that id is resolved through RLS. `programs_public_select` only exposes published rows,
// so an unpublished or foreign id resolves to nothing and the sale never starts. Price,
// currency, title and tenant all come from the row — never from the form — so a crafted POST
// cannot buy a $49 program for $1.
//
// This file may export only async functions (see verify:actions).

export type ActionState = { error?: string } | undefined

export async function buyProgram(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const programId = String(formData.get('programId') ?? '')
  if (!programId) return { error: 'Pick a program.' }

  // Anonymous, RLS-scoped read. Published-only is enforced by policy, not by this code.
  const supabase = await createClient()
  const { data: program } = await supabase
    .from('programs')
    .select('id, tenant_id, title, summary, price_cents, currency, is_published')
    .eq('id', programId)
    .eq('is_published', true)
    .maybeSingle()
  if (!program) return { error: 'That program is not available.' }
  // Published is not enough: a calendar program emptied while on sale would take the money and
  // deliver nothing (provisioning refuses it). A visitor cannot count its workouts, so ask.
  const { data: buyable } = await supabase.rpc('program_buyable', { _program: program.id })
  if (!buyable) return { error: 'That program is not available right now.' }
  // After the program checks, so "is there anything to buy" is answered the same with or
  // without Stripe — and can be exercised locally, where the keys are placeholders.
  if (!isStripeConfigured()) return { error: 'Payments are not set up yet.' }

  const origin = await getOrigin()
  let url: string | null = null
  try {
    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',
      // Stripe collects the address the receipt and the new account will use. We never see a
      // password: provisioning sends a sign-in link instead.
      customer_creation: 'always',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: program.currency as string,
            unit_amount: program.price_cents as number,
            product_data: {
              name: program.title as string,
              ...(program.summary ? { description: program.summary as string } : {}),
            },
          },
        },
      ],
      // The webhook provisions from these. Both are server-resolved, so metadata cannot be
      // used to point a purchase at a different tenant or a pricier program.
      metadata: {
        program_id: program.id as string,
        tenant_id: program.tenant_id as string,
      },
      success_url: `${origin}/p/thanks?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}`,
    })
    url = session.url
  } catch {
    return { error: 'Could not start checkout. Try again.' }
  }

  if (!url) return { error: 'Could not start checkout. Try again.' }
  redirect(url)
}
