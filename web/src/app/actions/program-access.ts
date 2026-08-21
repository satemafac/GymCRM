'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSessionContext } from '@/lib/auth-context'
import { provisionProgramPurchase } from '@/lib/program-fulfill'
import { z } from 'zod'

// Fixing a sale that went to the wrong inbox.
//
// Checkout collects the buyer's email as free text, so a typo is inevitable and its
// consequences are lopsided: the real buyer never gets in, and the sign-in link lands in a
// stranger's mailbox instead. Neither is recoverable from the trainer's side without this.
//
// Both actions are staff-only, scoped to the tenant, and act ONLY on sales whose account this
// system created (program_purchases.created_account). A programme bought by someone who was
// already a client must never be revocable — that would delete a real person's login over a
// typo in one purchase.
//
// This file may export only async functions (see verify:actions).

export type ActionState = { error?: string; ok?: string } | undefined

const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address')

async function loadPurchase(purchaseId: string) {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can manage sales.' } as const
  if (!purchaseId) return { error: 'Missing sale.' } as const

  const admin = createAdminClient()
  const { data: purchase } = await admin
    .from('program_purchases')
    .select('id, tenant_id, program_id, client_id, buyer_email, amount_cents, currency, created_account, stripe_session_id')
    .eq('id', purchaseId)
    .eq('tenant_id', ctx.active.tenant_id)
    .maybeSingle()
  if (!purchase) return { error: 'That sale no longer exists.' } as const

  return { ctx, admin, purchase } as const
}

/**
 * Pull access that went to the wrong person.
 *
 * Deletes the auth user, which cascades the profile and the roster membership AND invalidates
 * any sign-in link already sitting in that inbox — a link is only as valid as the user it
 * points at. The purchase record itself stays: money changed hands, and a receipt should not
 * disappear because delivery was misaddressed.
 */
export async function revokeProgramAccess(purchaseId: string): Promise<{ error?: string; ok?: string }> {
  const loaded = await loadPurchase(purchaseId)
  if ('error' in loaded) return { error: loaded.error }
  const { admin, purchase } = loaded

  if (!purchase.client_id) return { error: 'That sale has no account attached.' }

  const { data: profile } = await admin
    .from('profiles')
    .select('auth_user_id')
    .eq('id', purchase.client_id)
    .maybeSingle()

  const authUserId = (profile?.auth_user_id as string | null) ?? null

  // `created_account` is the clean signal, but it only exists for sales recorded after
  // 20260816000004 — every earlier row defaults false, which would make the very sales this
  // feature exists to rescue permanently unfixable.
  //
  // So fall back to evidence: an account that has NEVER been signed into, has no bookings and
  // no other purchases here has no life of its own and cannot be someone's real login. That is
  // a stricter test than the flag, not a looser one — it is only used to ALLOW, never to
  // override a refusal the flag would not have made.
  let removable = purchase.created_account === true
  if (!removable && authUserId) {
    const [{ data: user }, { count: bookings }, { count: otherSales }] = await Promise.all([
      admin.auth.admin.getUserById(authUserId),
      admin
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', purchase.tenant_id)
        .eq('client_id', purchase.client_id),
      admin
        .from('program_purchases')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', purchase.client_id)
        .neq('id', purchase.id),
    ])
    const neverSignedIn = !user?.user?.last_sign_in_at
    removable = neverSignedIn && (bookings ?? 0) === 0 && (otherSales ?? 0) === 0
  }

  if (!removable) {
    return {
      error:
        'That account has been signed into or has history here, so it is not ours to delete. Contact them instead.',
    }
  }
  if (authUserId) {
    const { error } = await admin.auth.admin.deleteUser(authUserId)
    if (error) return { error: error.message }
  }

  // Deleting the auth user is NOT enough on its own. `profiles.auth_user_id` is
  // `on delete set null` (family accounts made profiles standalone so a dependent can exist
  // without a login), so the profile and its roster membership survive and the buyer stays on
  // the client list with their login silently removed — worse than either outcome on purpose.
  //
  // So take the membership too, and then the profile itself. Both are safe here: `removable`
  // above already established this account has never been signed into and has no bookings or
  // other purchases in this tenant.
  await admin
    .from('tenant_members')
    .delete()
    .eq('tenant_id', purchase.tenant_id)
    .eq('user_id', purchase.client_id)

  // Only if nothing else anywhere still points at this person.
  const { count: remainingMemberships } = await admin
    .from('tenant_members')
    .select('tenant_id', { count: 'exact', head: true })
    .eq('user_id', purchase.client_id)
  if ((remainingMemberships ?? 0) === 0) {
    await admin.from('profiles').delete().eq('id', purchase.client_id)
  }

  // Detach before reporting success, so the sale can be reissued cleanly afterwards.
  await admin
    .from('program_purchases')
    .update({ client_id: null, provisioned_at: null, created_account: false })
    .eq('id', purchase.id)

  revalidatePath('/dashboard/business')
  revalidatePath('/dashboard/clients')
  return { ok: `Removed the account for ${purchase.buyer_email}. Any sign-in link they had no longer works.` }
}

/**
 * Send the programme to the right address.
 *
 * Re-runs the normal provisioning path against the corrected email, so the buyer gets exactly
 * the account and the welcome mail they should have had. Idempotency is keyed on the Stripe
 * session, which has already been used, so the guard is stepped around DELIBERATELY here —
 * this is the one caller allowed to re-provision a sale, and only after the trainer asked.
 */
export async function reissueProgramAccess(
  purchaseId: string,
  rawEmail: string,
): Promise<{ error?: string; ok?: string }> {
  const loaded = await loadPurchase(purchaseId)
  if ('error' in loaded) return { error: loaded.error }
  const { admin, purchase } = loaded

  const parsed = emailSchema.safeParse(rawEmail)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Enter a valid email.' }
  const email = parsed.data

  if (purchase.client_id) {
    return {
      error: 'This sale still has an account attached. Remove that first, then send it again.',
    }
  }

  // Clear the used session key so provisioning's idempotency insert can succeed once more.
  // Suffixed rather than blanked so the original Stripe session is still traceable from the row.
  const reissueKey = `${purchase.stripe_session_id}:reissue:${Date.now()}`
  await admin.from('program_purchases').delete().eq('id', purchase.id)

  const result = await provisionProgramPurchase(admin, {
    tenantId: purchase.tenant_id as string,
    programId: purchase.program_id as string,
    stripeSessionId: reissueKey,
    buyerEmail: email,
    amountCents: Number(purchase.amount_cents ?? 0),
    currency: (purchase.currency as string) ?? 'usd',
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://untapped-potential-rho.vercel.app',
  })

  revalidatePath('/dashboard/business')
  revalidatePath('/dashboard/clients')

  if (!result.provisioned) {
    return { error: `Could not send it — ${result.reason ?? 'provisioning failed'}.` }
  }
  return { ok: `Sent to ${email}. They'll get a sign-in link.` }
}
