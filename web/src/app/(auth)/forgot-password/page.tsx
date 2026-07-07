'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { requestPasswordReset, type ActionState } from '@/app/actions/auth'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'

export default function ForgotPasswordPage() {
  const [state, action] = useActionState<ActionState, FormData>(requestPasswordReset, undefined)

  return (
    <div className="rounded-2xl border border-border bg-card p-8">
      <h1 className="text-xl font-medium text-fg">Reset password</h1>
      <p className="mt-1 text-sm text-muted">We&apos;ll email you a reset link.</p>

      <form action={action} className="mt-6 space-y-4">
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <FieldError message={state?.error} />
        <SubmitButton>Send reset link</SubmitButton>
      </form>

      <p className="mt-4 text-sm">
        <Link href="/login" className="text-muted hover:text-fg">
          Back to log in
        </Link>
      </p>
    </div>
  )
}
