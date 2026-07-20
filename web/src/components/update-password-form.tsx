'use client'

import { useActionState } from 'react'
import { updatePassword, type ActionState } from '@/app/actions/auth'
import { Label, FieldError, SubmitButton } from '@/components/ui/form'
import { PasswordInput } from '@/components/ui/password-input'

export function UpdatePasswordForm() {
  const [state, action] = useActionState<ActionState, FormData>(updatePassword, undefined)

  return (
    <form action={action} className="mt-6 space-y-4">
      <div>
        <Label htmlFor="password">New password</Label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          required
          autoFocus
        />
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
      <SubmitButton>Set new password</SubmitButton>
    </form>
  )
}
