'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { getOrigin } from '@/lib/origin'
import { sendInviteEmail } from '@/lib/email'
import { inviteSchema, acceptInviteSchema } from '@/lib/validators'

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
