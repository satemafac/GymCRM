'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { sendProgressReport, type ActionState } from '@/app/actions/progress-reports'
import { Label, MiniSubmit } from '@/components/ui/form'

/**
 * Send the report on screen to the client (O31). The note is in state, and the form's reset is
 * cancelled: a refused send must not wipe what the trainer wrote (CLAUDE.md).
 */
export function SendReportForm({ clientId, firstName, from, to }: { clientId: string; firstName: string; from: string; to: string }) {
  const [state, action] = useActionState<ActionState, FormData>(sendProgressReport, undefined)
  const [note, setNote] = useState('')
  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="to" value={to} />
      <div>
        <Label htmlFor="report-note">A note for {firstName} (optional)</Label>
        <textarea
          id="report-note"
          name="note"
          rows={4}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Big jump on the squat. Next block: more volume on the upper body."
          className="min-h-11 w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
        />
      </div>
      <p className="text-xs text-subtle">
        {`${firstName} gets a notice and an email with a link. The report stays in the app for them.`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Send to {firstName}</MiniSubmit>
        {state?.error && (
          <span role="alert" className="text-sm text-danger">
            {state.error}
          </span>
        )}
        {state?.ok && state.reportId && (
          <span role="status" className="text-sm text-brand">
            {'Sent. '}
            <Link href={`/dashboard/progress/${state.reportId}`} className="underline underline-offset-4">
              See what they see
            </Link>
          </span>
        )}
      </div>
    </form>
  )
}
