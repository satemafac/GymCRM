'use client'

import { useActionState } from 'react'
import { createInvite, type ActionState } from '@/app/actions/invitations'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'

export function InviteClientForm() {
  const [state, action] = useActionState<ActionState, FormData>(createInvite, undefined)

  return (
    <form action={action} className="space-y-3">
      <div>
        <Label htmlFor="invite-email">Invite a client by email</Label>
        <Input id="invite-email" name="email" type="email" placeholder="client@email.com" required />
        <input type="hidden" name="role" value="client" />
      </div>
      <SubmitButton>Send invite</SubmitButton>
      {state?.ok && <p className="text-sm text-success">{state.ok}</p>}
      <FieldError message={state?.error} />
    </form>
  )
}
