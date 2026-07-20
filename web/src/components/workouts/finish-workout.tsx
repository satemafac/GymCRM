'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { finishWorkout } from '@/app/actions/logging'
import { Label } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

export function FinishWorkout({ assignmentId }: { assignmentId: string }) {
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function commit() {
    setAsking(false)
    startTransition(async () => {
      const res = await finishWorkout(assignmentId, note)
      if (res.error) setError(res.error)
      else router.refresh()
    })
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <Label htmlFor="finish-note">How did it go? (optional)</Label>
      <textarea
        id="finish-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        placeholder="Left shoulder felt tight on the presses."
        className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
      />

      <button
        type="button"
        disabled={pending}
        onClick={() => setAsking(true)}
        className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg bg-brand px-4 font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100"
      >
        {pending ? 'Saving…' : 'Finish workout'}
      </button>

      {error && <p className="mt-2 text-sm text-danger">{error}</p>}

      <ConfirmDialog
        open={asking}
        title="Finish this workout?"
        message="Your trainer will see it as complete, and the sets become read-only."
        confirmLabel="Finish"
        destructive={false}
        onCancel={() => setAsking(false)}
        onConfirm={commit}
      />
    </div>
  )
}
