'use client'

import { useActionState } from 'react'
import { addDependent, type ActionState } from '@/app/actions/family'
import { Input, MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'

// A guardian adds a family member (e.g. their child). The dependent gets their own
// schedule and credits; they don't need a login.
export function AddDependentForm({ guardianId }: { guardianId?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(addDependent, undefined)
  useActionRefresh(state)
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      {guardianId && <input type="hidden" name="guardianId" value={guardianId} />}
      <Input
        name="fullName"
        placeholder="Family member's name"
        required
        className="w-56 px-3 py-1.5 text-sm"
        aria-label="Family member's name"
      />
      <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
        Add
      </MiniSubmit>
      {state?.error && <span className="text-xs text-danger">{state.error}</span>}
      {state?.ok && <span className="text-xs text-brand">{state.ok}</span>}
    </form>
  )
}
