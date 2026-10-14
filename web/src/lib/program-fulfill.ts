import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { sendProgramWelcomeEmail } from '@/lib/email'
import { tenantToday } from '@/lib/check-in-data'

type Admin = ReturnType<typeof createAdminClient>

// Turning a payment from a stranger into an account, without the trainer touching anything.
//
// SECURITY SHAPE, because this is the only place in the app where an auth user is created by
// something other than a person signing up:
//
//   * The buyer's email comes from Stripe and is NOT proof of ownership — Stripe collects it,
//     it does not verify it. So possession is never assumed: we email a sign-in link to that
//     address and the success page promises nothing more. Someone who pays using another
//     person's address buys that person a programme; they do not get into the account, because
//     the only way in arrives in the victim's inbox, not on the buyer's screen.
//   * An email that already has an account is LINKED, never recreated, so a purchase can't be
//     used to overwrite or duplicate an existing login.
//   * Every step is idempotent. Stripe retries deliveries, and the whole function is guarded by
//     the unique stripe_session_id insert below: a replay loses the race, returns early, and
//     cannot mail a second link or add a second membership.

export type ProvisionResult = {
  provisioned: boolean
  reason?: string
  buyerEmail?: string
  programTitle?: string
}

export async function provisionProgramPurchase(
  admin: Admin,
  opts: {
    tenantId: string
    programId: string
    stripeSessionId: string
    buyerEmail: string
    /** Billing name from Stripe, if the payment method supplied one. */
    buyerName?: string | null
    amountCents: number
    currency: string
    siteUrl: string
  },
): Promise<ProvisionResult> {
  const email = opts.buyerEmail.trim().toLowerCase()
  if (!email) return { provisioned: false, reason: 'no buyer email on the session' }

  // THE idempotency gate. The unique index on stripe_session_id means a retried delivery
  // fails here and we stop — before creating a user, a membership, or an email.
  const { data: purchase, error: insertErr } = await admin
    .from('program_purchases')
    .insert({
      tenant_id: opts.tenantId,
      program_id: opts.programId,
      buyer_email: email,
      amount_cents: opts.amountCents,
      currency: opts.currency,
      stripe_session_id: opts.stripeSessionId,
    })
    .select('id')
    .single()
  if (insertErr || !purchase) {
    return { provisioned: false, reason: 'already handled (or could not record the sale)' }
  }

  const { data: program } = await admin
    .from('programs')
    .select('title, kind')
    .eq('id', opts.programId)
    .maybeSingle()
  const { data: tenant } = await admin
    .from('tenants')
    .select('name')
    .eq('id', opts.tenantId)
    .maybeSingle()
  const programTitle = (program?.title as string) ?? 'your programme'
  const tenantName = (tenant?.name as string) ?? 'your trainer'

  // Existing login? Reuse it. Creating a second user for an address that already has one would
  // orphan whichever the person doesn't sign into.
  let createdAccount = false
  let userId: string | null = null
  for (let page = 1; page <= 5 && !userId; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    userId = data?.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null
    if ((data?.users.length ?? 0) < 200) break
  }

  if (!userId) {
    const name = opts.buyerName?.trim()
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      // The signup trigger reads full_name out of user metadata, so passing Stripe's billing
      // name here is what stops a new buyer showing up on the roster as a raw email address.
      // Only ever set on CREATE — an existing client's name is theirs, not the billing name on
      // whatever card happened to pay.
      ...(name ? { user_metadata: { full_name: name } } : {}),
      // Confirmed because the sign-in link we send IS the confirmation: it only works from
      // their inbox. Leaving it unconfirmed would send a second, redundant email.
      email_confirm: true,
    })
    if (createErr || !created?.user) {
      return { provisioned: false, reason: createErr?.message ?? 'could not create the account' }
    }
    userId = created.user.id
    createdAccount = true
  }

  // A profiles row is created by a DB trigger on signup; read it back rather than assuming.
  const { data: profile } = await admin
    .from('profiles')
    .select('id')
    .eq('auth_user_id', userId)
    .maybeSingle()
  if (!profile) return { provisioned: false, reason: 'profile not found for the new user' }

  // Put them on the roster. Ignoring conflicts means an existing client who buys a programme
  // keeps their current membership and role rather than being demoted to 'client'.
  await admin.from('tenant_members').upsert(
    {
      tenant_id: opts.tenantId,
      user_id: profile.id,
      role: 'client',
      status: 'active',
    },
    { onConflict: 'tenant_id,user_id', ignoreDuplicates: true },
  )

  // Who bought it, recorded BEFORE delivery: a calendar program's delivery (assign_program)
  // checks that the purchase is this client's, so the sale has to say so first.
  await admin
    .from('program_purchases')
    .update({
      client_id: profile.id,
      // Records whether this sale is what brought the account into existence — the only case
      // in which revoking it is safe. See 20260816000004.
      created_account: createdAccount,
    })
    .eq('id', purchase.id)

  // Safe to run unguarded: this whole function is already behind the unique stripe_session_id
  // insert above, so a Stripe retry never reaches delivery twice.
  if (program?.kind === 'calendar') {
    // A calendar program (O8): put them on it from the day they buy — in the studio's date, not
    // the server's — exactly as a trainer would, through the same function. The purchase marks
    // every workout as bought, which is what lets an in-person buyer see what they paid for.
    const { error: assignErr } = await admin.rpc('assign_program', {
      _program: opts.programId,
      _client: profile.id,
      _start: await tenantToday(admin, opts.tenantId),
      _purchase: purchase.id,
    })
    if (assignErr) {
      // Left unprovisioned on purpose: the sale shows as not delivered in the trainer's sales
      // list, where it can be re-sent, rather than looking fine with nothing in the calendar.
      return { provisioned: false, reason: `could not start the program: ${assignErr.message}` }
    }
  } else {
    await deliverFixedProgram(admin, opts.tenantId, opts.programId, profile.id as string)
  }

  await admin
    .from('program_purchases')
    .update({ provisioned_at: new Date().toISOString() })
    .eq('id', purchase.id)

  // The sign-in link. Generated server-side and sent to the address — never returned to the
  // caller, so it cannot leak onto the success page of whoever did the paying.
  //
  // Built by hand around `hashed_token` rather than using generateLink's own action_link.
  // Pointing Supabase's verify endpoint straight at /dashboard (what this did first) skips the
  // app's /auth/callback entirely, so the token is never exchanged for a session: the buyer
  // lands logged-out, middleware bounces them to /login, and a perfectly good account reads as
  // "that email doesn't have an account". The callback already handles token_hash + type via
  // verifyOtp — which is also the flow that survives an email click, since PKCE needs a
  // code_verifier cookie the mail app doesn't have.
  const { data: link } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  const hashedToken = link?.properties?.hashed_token

  await sendProgramWelcomeEmail({
    to: email,
    tenantName,
    programTitle,
    signInUrl: hashedToken
      ? `${opts.siteUrl}/auth/callback?token_hash=${encodeURIComponent(hashedToken)}&type=magiclink&next=%2Fdashboard`
      : `${opts.siteUrl}/login`,
  })

  return { provisioned: true, buyerEmail: email, programTitle }
}

/**
 * A program sold before calendar programs: every workout attached to it, assigned undated so the
 * buyer works through it at their own pace. Ordinary workout_assignments, so the whole Phase 2
 * player — prescriptions, offline logging, rest timer, PRs — just works.
 */
async function deliverFixedProgram(admin: Admin, tenantId: string, programId: string, clientId: string) {
  const { data: contents } = await admin
    .from('program_templates')
    .select('template_id, position, workout_templates(name)')
    .eq('program_id', programId)
    .order('position', { ascending: true })

  type NewAssignment = {
    tenant_id: string
    client_id: string
    template_id: string
    title: string
    scheduled_on: null
    program_id: string
  }
  const assignments: NewAssignment[] = []
  for (const row of contents ?? []) {
    const name = (row as unknown as { workout_templates?: { name?: string } }).workout_templates?.name
    if (!name) continue
    assignments.push({
      tenant_id: tenantId,
      client_id: clientId,
      template_id: row.template_id as string,
      title: name,
      scheduled_on: null,
      // Provenance, so the buyer's programme card can show its own workouts rather than
      // pointing at an undifferentiated list.
      program_id: programId,
    })
  }

  if (assignments.length > 0) {
    await admin.from('workout_assignments').insert(assignments)
  }
}
