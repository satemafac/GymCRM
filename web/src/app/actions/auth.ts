'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { finalizeSignup } from '@/lib/finalize-signup'
import { getOrigin } from '@/lib/origin'
import {
  signInSchema,
  signUpTrainerSchema,
  emailSchema,
  updatePasswordSchema,
} from '@/lib/validators'
import { slugify } from '@/lib/utils'

export type ActionState = { error?: string } | undefined

export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signInSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) {
    if (/not confirmed|confirm/i.test(error.message)) {
      return { error: 'Please confirm your email first — check your inbox for the confirmation link.' }
    }
    return { error: error.message }
  }

  await finalizeSignup() // safety net if the tenant/invite wasn't set up yet

  const next = (formData.get('next') as string) || '/dashboard'
  redirect(next)
}

export async function signUpTrainer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signUpTrainerSchema.safeParse({
    fullName: formData.get('fullName'),
    businessName: formData.get('businessName'),
    email: formData.get('email'),
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${await getOrigin()}/auth/callback`,
      data: {
        full_name: parsed.data.fullName,
        pending_tenant_name: parsed.data.businessName,
        pending_tenant_slug: slugify(parsed.data.businessName),
      },
    },
  })
  if (error) return { error: error.message }

  // Email confirmation off -> session now: finish setup and go in.
  if (data.session) {
    await finalizeSignup()
    redirect('/dashboard')
  }

  // Email confirmation on -> no session yet. Tenant is created after they confirm
  // (via the callback / first login). Tell them to check their email.
  redirect('/check-email')
}

export async function signOut(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function requestPasswordReset(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = emailSchema.safeParse({ email: formData.get('email') })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await getOrigin()}/auth/callback?next=/account/password`,
  })
  if (error) return { error: error.message }
  redirect('/check-email')
}

// Set a new password. This is the far end of the reset flow: the recovery link lands on
// /auth/callback, which establishes a session and forwards here. updateUser applies the
// change to whoever is currently signed in, so the recovery session — or a logged-in user
// changing their own password — both work, and neither can set anyone else's.
export async function updatePassword(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = updatePasswordSchema.safeParse({
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  // Belt-and-braces: middleware already gates /account, but a recovery link that has
  // expired lands here with no session, and "your link expired" beats a silent no-op.
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Your reset link has expired. Request a new one.' }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error) return { error: error.message }

  redirect('/dashboard')
}
