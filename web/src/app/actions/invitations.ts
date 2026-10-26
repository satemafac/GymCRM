'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { tenantSender } from '@/lib/tenant-sender'
import { getSessionContext } from '@/lib/auth-context'
import { getOrigin } from '@/lib/origin'
import { revalidatePath } from 'next/cache'
import { sendInviteEmail, sendBulkEmail, inviteHtml } from '@/lib/email'
import { inviteSchema, bulkInviteSchema, acceptInviteSchema } from '@/lib/validators'
import { parseEmails } from '@/lib/parse-emails'

export type ActionState = { error?: string; ok?: string } | undefined

// Trainer/owner creates an invite for a client (or another trainer) in their active tenant.
export async function createInvite(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = inviteSchema.safeParse({
    email: formData.get('email'),
    role: formData.get('role') ?? 'client',
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can invite' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('invitations')
    .insert({
      tenant_id: ctx.active.tenant_id,
      email: parsed.data.email,
      role: parsed.data.role,
      invited_by: ctx.profileId,
    })
    .select('token')
    .single()
  if (error) return { error: error.message }

  const origin = await getOrigin()
  const result = await sendInviteEmail({
    to: parsed.data.email,
    sender: await tenantSender(createAdminClient(), ctx.active.tenant_id),
    tenantName: ctx.active.tenants?.name ?? 'your trainer',
    inviterName: ctx.user.email,
    acceptUrl: `${origin}/invite/${data.token}`,
  })

  return {
    ok: result.sent
      ? `Invite sent to ${parsed.data.email}`
      : `Invite created. Email not sent (${result.reason}). Link: ${origin}/invite/${data.token}`,
  }
}

/**
 * Invite several people at once.
 *
 * Reports what happened to every address rather than a count. Moving a roster across is the
 * one job where "18 sent" is not good enough — he needs to know WHICH two were skipped, or he
 * will spend the evening comparing two lists by eye.
 *
 * Already-a-member and already-invited are outcomes, not errors: re-pasting the same list
 * after adding two names is exactly what someone does, and it must be safe.
 */
export async function createInvites(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can invite' }

  const { valid: parsedEmails, invalid } = parseEmails(String(formData.get('emails') ?? ''))
  const parsed = bulkInviteSchema.safeParse({
    emails: parsedEmails,
    role: formData.get('role') ?? 'client',
  })
  if (!parsed.success) {
    // A paste of only junk should say so, rather than "add at least one email address".
    if (invalid.length > 0) return { error: `Not a valid email: ${invalid.slice(0, 3).join(', ')}` }
    return { error: parsed.error.issues[0].message }
  }
  const { emails, role } = parsed.data
  const tenantId = ctx.active.tenant_id

  const supabase = await createClient()
  const origin = await getOrigin()
  const tenantName = ctx.active.tenants?.name ?? 'your trainer'

  // Who is already here. Both checked up front in two queries rather than per address —
  // a 60-name paste should not be 120 round trips.
  const [{ data: members }, { data: pending }] = await Promise.all([
    supabase
      .from('tenant_members')
      .select('profiles:user_id(email)')
      .eq('tenant_id', tenantId)
      .eq('status', 'active'),
    supabase
      .from('invitations')
      .select('email')
      .eq('tenant_id', tenantId)
      .eq('status', 'pending'),
  ])
  const existing = new Set(
    (members ?? [])
      .map((m) => (m.profiles as { email?: string } | null)?.email?.toLowerCase())
      .filter((e): e is string => !!e),
  )
  const invited = new Set(
    (pending ?? []).map((i) => (i.email ?? '').toLowerCase()).filter(Boolean),
  )

  const skippedMember = emails.filter((e) => existing.has(e))
  const skippedInvited = emails.filter((e) => !existing.has(e) && invited.has(e))
  const toInvite = emails.filter((e) => !existing.has(e) && !invited.has(e))

  if (toInvite.length === 0) {
    const parts = [
      skippedMember.length ? `${skippedMember.length} already on your roster` : '',
      skippedInvited.length ? `${skippedInvited.length} already invited` : '',
    ].filter(Boolean)
    return { ok: `Nothing to send — ${parts.join(', ')}.` }
  }

  const { data: rows, error } = await supabase
    .from('invitations')
    .insert(
      toInvite.map((email) => ({
        tenant_id: tenantId,
        email,
        role,
        invited_by: ctx.profileId,
      })),
    )
    .select('email, token')
  if (error) return { error: error.message }

  const messages = (rows ?? []).map((r) => ({
    to: r.email as string,
    subject: `You've been invited to ${tenantName}`,
    html: inviteHtml({
      tenantName,
      inviterName: ctx.user.email,
      acceptUrl: `${origin}/invite/${r.token}`,
    }),
  }))
  const { sent, failed, reason } = await sendBulkEmail(
    messages,
    await tenantSender(createAdminClient(), tenantId),
  )

  // The invitations exist either way — that is the point of reporting the failure rather than
  // rolling back. A trainer whose email is misconfigured can still hand the links out, which
  // is exactly what he had to do on the 2026-09-07 call when the invite went to spam.
  const bits = [`${sent} invite${sent === 1 ? '' : 's'} sent`]
  if (failed > 0) bits.push(`${failed} not emailed (${reason ?? 'send failed'}) — links are on the roster`)
  if (skippedMember.length) bits.push(`${skippedMember.length} already on your roster`)
  if (skippedInvited.length) bits.push(`${skippedInvited.length} already invited`)
  if (invalid.length) bits.push(`${invalid.length} not a valid address`)

  revalidatePath('/dashboard/clients')
  return { ok: bits.join(' · ') }
}

// Invitee accepts: creates their account (invited email), then joins the tenant via RPC.
export async function acceptInvite(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = acceptInviteSchema.safeParse({
    token: formData.get('token'),
    fullName: formData.get('fullName'),
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()

  // Trust the invited email from the invitation, not client input.
  const { data: details } = await supabase.rpc('invitation_details', { _token: parsed.data.token })
  const invite = Array.isArray(details) ? details[0] : details
  if (!invite) return { error: 'Invitation not found' }
  if (invite.status !== 'pending') return { error: `Invitation is ${invite.status}` }
  if (new Date(invite.expires_at) < new Date()) return { error: 'Invitation expired' }

  const origin = await getOrigin()
  const { data: signUp, error: signUpError } = await supabase.auth.signUp({
    email: invite.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
      // Carried so the join completes after email confirmation (callback / first login).
      data: { full_name: parsed.data.fullName, pending_invite_token: parsed.data.token },
    },
  })
  if (signUpError) return { error: signUpError.message }
  if (!signUp.session) {
    // Confirmations on (prod): they confirm, then the join runs via the callback.
    redirect('/check-email')
  }

  const { error: acceptError } = await supabase.rpc('accept_invitation', {
    _token: parsed.data.token,
  })
  if (acceptError) return { error: acceptError.message }

  redirect('/dashboard')
}
