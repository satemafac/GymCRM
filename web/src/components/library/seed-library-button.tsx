'use client'

import { useActionState } from 'react'
import { seedLibrary, type ActionState } from '@/app/actions/exercises'
import { MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'

// seedLibrary takes no form data, so the action signature ignores its arguments; the RPC
// behind it is idempotent, which is what makes a double-click harmless.
async function seed(): Promise<ActionState> {
  return seedLibrary()
}

export function SeedLibraryButton() {
  const [state, action] = useActionState<ActionState, FormData>(seed, undefined)
  useActionRefresh(state)
  return (
    <form action={action} className="flex flex-col items-center gap-2">
      <MiniSubmit className="bg-brand px-5 text-brand-foreground hover:opacity-90">
        Load my 127 exercises
      </MiniSubmit>
      {state?.error && <span className="text-sm text-danger">{state.error}</span>}
      {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
    </form>
  )
}
