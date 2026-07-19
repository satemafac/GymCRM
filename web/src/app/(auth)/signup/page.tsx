'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { signUpTrainer, type ActionState } from '@/app/actions/auth'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'
import { PasswordInput } from '@/components/ui/password-input'

export default function SignupPage() {
  const [state, action] = useActionState<ActionState, FormData>(signUpTrainer, undefined)

  return (
    <div className="rounded-2xl border border-border bg-card p-8">
      <h1 className="text-xl font-medium text-fg">Create your platform</h1>
      <p className="mt-1 text-sm text-muted">Set up your trainer account and business.</p>

      <form action={action} className="mt-6 space-y-4">
        <div>
          <Label htmlFor="fullName">Your name</Label>
          <Input id="fullName" name="fullName" autoComplete="name" required />
        </div>
        <div>
          <Label htmlFor="businessName">Business name</Label>
          <Input id="businessName" name="businessName" required />
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} required />
        </div>
        <div>
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <PasswordInput
            id="confirmPassword"
            name="confirmPassword"
            autoComplete="new-password"
            required
          />
        </div>
        <FieldError message={state?.error} />
        <SubmitButton>Create account</SubmitButton>
      </form>

      <p className="mt-4 text-sm text-muted">
        Already have an account?{' '}
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center text-brand transition-opacity hover:opacity-90"
        >
          Log in
        </Link>
      </p>
    </div>
  )
}
