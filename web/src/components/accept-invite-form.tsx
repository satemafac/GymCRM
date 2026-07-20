'use client'

import { useActionState } from 'react'
import { acceptInvite, type ActionState } from '@/app/actions/invitations'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'
import { PasswordInput } from '@/components/ui/password-input'

export function AcceptInviteForm({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState<ActionState, FormData>(acceptInvite, undefined)

  return (
    <form action={action} className="mt-6 space-y-4">
      <input type="hidden" name="token" value={token} />
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" value={email} disabled />
      </div>
      <div>
        <Label htmlFor="fullName">Your name</Label>
        <Input id="fullName" name="fullName" autoComplete="name" required />
      </div>
      <div>
        <Label htmlFor="password">Create a password</Label>
        <PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} required />
      </div>
      <div>
        <Label htmlFor="confirmPassword">Confirm password</Label>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </div>
      <FieldError message={state?.error} />
      <SubmitButton>Accept & join</SubmitButton>
    </form>
  )
}
