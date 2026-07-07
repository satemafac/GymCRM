'use client'

import { useActionState } from 'react'
import { createWorkspace, type ActionState } from '@/app/actions/tenant'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'

export function CreateWorkspaceForm() {
  const [state, action] = useActionState<ActionState, FormData>(createWorkspace, undefined)

  return (
    <form action={action} className="space-y-4">
      <div>
        <Label htmlFor="businessName">Business name</Label>
        <Input id="businessName" name="businessName" placeholder="Untapped Potential Performance" required />
      </div>
      <FieldError message={state?.error} />
      <SubmitButton>Create workspace</SubmitButton>
    </form>
  )
}
