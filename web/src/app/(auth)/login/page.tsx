'use client'

import { Suspense, useActionState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { signIn, type ActionState } from '@/app/actions/auth'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'
import { PasswordInput } from '@/components/ui/password-input'

function LoginForm() {
  const [state, action] = useActionState<ActionState, FormData>(signIn, undefined)
  const params = useSearchParams()
  const notice = params.get('confirmed')
    ? 'Email confirmed — log in to continue.'
    : params.get('error')
      ? "We couldn't sign you in automatically. Please log in."
      : undefined

  return (
    <div className="rounded-2xl border border-border bg-card p-8">
      <h1 className="text-xl font-medium text-fg">Log in</h1>
      <p className="mt-1 text-sm text-muted">Welcome back.</p>

      {notice && (
        <p className="mt-4 rounded-lg border border-border bg-elevated px-3 py-2 text-sm text-brand">
          {notice}
        </p>
      )}

      <form action={action} className="mt-6 space-y-4">
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" name="password" autoComplete="current-password" required />
        </div>
        <FieldError message={state?.error} />
        <SubmitButton>Log in</SubmitButton>
      </form>

      <div className="mt-4 flex justify-between text-sm">
        <Link href="/forgot-password" className="text-muted hover:text-fg">
          Forgot password?
        </Link>
        <Link href="/signup" className="text-brand hover:opacity-90">
          Create account
        </Link>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  )
}
