'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { signInSchema, signUpTrainerSchema, emailSchema } from '@/lib/validators'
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
  if (error) return { error: error.message }

  const next = (formData.get('next') as string) || '/dashboard'
  redirect(next)
}

export async function signUpTrainer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signUpTrainerSchema.safeParse({
    fullName: formData.get('fullName'),
    businessName: formData.get('businessName'),
    email: formData.get('email'),
    password: formData.get('password'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName } },
  })
  if (error) return { error: error.message }

  // With email confirmations off (local dev) a session exists immediately; create the tenant now.
  if (data.session) {
    const { error: rpcError } = await supabase.rpc('create_tenant', {
      _name: parsed.data.businessName,
      _slug: slugify(parsed.data.businessName),
      _branding: { theme: 'dark' },
    })
    if (rpcError) return { error: `Account created but tenant setup failed: ${rpcError.message}` }
    redirect('/dashboard')
  }

  // Confirmations on (prod): finish tenant setup after the user confirms + first login.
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
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/account/password`,
  })
  if (error) return { error: error.message }
  redirect('/check-email')
}
