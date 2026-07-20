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
    <form action={action} className="flex w-full flex-wrap items-center gap-2 text-left">
      {guardianId && <input type="hidden" name="guardianId" value={guardianId} />}
      {/* Fluid on phones, fixed once there's room. A hard w-56 here ran 41px off the right
          edge of a 375px screen — the field can't shrink, and min-w-0 is what lets a flex
          child give up its intrinsic width instead of forcing the row wider. */}
      <Input
        name="fullName"
        placeholder="Family member's name"
        required
        className="w-full min-w-0 flex-1 sm:w-56 sm:flex-none"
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
