'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { signIn, type ActionState } from '@/app/actions/auth'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'

export default function LoginPage() {
  const [state, action] = useActionState<ActionState, FormData>(signIn, undefined)

  return (
    <div className="rounded-2xl border border-border bg-card p-8">
      <h1 className="text-xl font-medium text-fg">Log in</h1>
      <p className="mt-1 text-sm text-muted">Welcome back.</p>

      <form action={action} className="mt-6 space-y-4">
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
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
