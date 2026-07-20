'use client'

import { useActionState } from 'react'
import { updateBusiness, type ActionState } from '@/app/actions/tenant'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'

export function BusinessForm({ name, bio }: { name: string; bio: string | null }) {
  const [state, action] = useActionState<ActionState, FormData>(updateBusiness, undefined)

  return (
    <form action={action} className="space-y-5">
      <div>
        <Label htmlFor="name">Business name</Label>
        <Input id="name" name="name" defaultValue={name} required maxLength={120} />
      </div>

      <div>
        <Label htmlFor="bio">About your coaching</Label>
        <textarea
          id="bio"
          name="bio"
          rows={5}
          maxLength={2000}
          defaultValue={bio ?? ''}
          placeholder="Certified strength coach in Frederick, MD. I work with busy adults who want to get strong, move well, and stay consistent — in person or online."
          className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
        />
        <p className="mt-1 text-xs text-subtle">Shown to your clients. A sentence or two is plenty.</p>
      </div>

      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <SubmitButton>Save</SubmitButton>
    </form>
  )
}
