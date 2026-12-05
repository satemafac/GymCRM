'use client'

import { useActionState, useState } from 'react'
import { PlusIcon } from '@heroicons/react/24/outline'
import { createCalendarProgram, type ActionState } from '@/app/actions/program-calendar'
import { Input, Label, MiniSubmit } from '@/components/ui/form'

export function NewProgram() {
  const [state, action] = useActionState<ActionState, FormData>(createCalendarProgram, undefined)
  const [open, setOpen] = useState(false)

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <PlusIcon className="h-4 w-4" aria-hidden />
        New program
      </button>
    )
  }

  // Creating opens the program itself (the action redirects), so there is nothing to reset here.
  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <Label htmlFor="program-title">Program name</Label>
        <Input id="program-title" name="title" placeholder="12-week beginner" maxLength={120} required autoFocus />
      </div>
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
        <div>
          <Label htmlFor="program-weeks">Weeks</Label>
          <Input
            id="program-weeks"
            name="weeks"
            type="number"
            inputMode="numeric"
            min={1}
            max={52}
            // His default block (email of 2026-12-02): 8 weeks, so a block program has room for its
            // week-4 deload as well as max strength and the peak.
            defaultValue={8}
            required
          />
        </div>
        <div>
          <Label htmlFor="program-summary">Notes for clients (optional)</Label>
          <Input id="program-summary" name="summary" placeholder="Three full-body days a week" maxLength={500} />
        </div>
      </div>
      <p className="text-xs text-subtle">
        You can add or remove weeks later, and repeat a week you have built.
      </p>
      <div className="flex items-center gap-2">
        <MiniSubmit className="bg-brand px-4 text-brand-foreground hover:opacity-90">Create program</MiniSubmit>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm text-muted transition-colors hover:text-fg"
        >
          Cancel
        </button>
      </div>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
    </form>
  )
}
