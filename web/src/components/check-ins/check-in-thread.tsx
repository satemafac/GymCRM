'use client'

import { useActionState } from 'react'
import { postMessage, type ActionState } from '@/app/actions/check-ins'
import { MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { formatDateTime } from '@/lib/utils'
import type { MessageRow } from '@/lib/check-in-data'

export function CheckInThread({
  checkInId,
  messages,
  meId,
  placeholder,
}: {
  checkInId: string
  messages: MessageRow[]
  meId: string
  placeholder: string
}) {
  const [state, action] = useActionState<ActionState, FormData>(postMessage, undefined)
  useActionRefresh(state)

  return (
    <div className="space-y-3">
      {messages.map((m) => {
        const mine = m.authorId === meId
        return (
          <div
            key={m.id}
            className={`max-w-[85%] rounded-xl px-4 py-3 ${
              mine
                ? 'ml-auto bg-brand/10 text-fg'
                : 'mr-auto border border-border bg-card text-fg'
            }`}
          >
            <p className="whitespace-pre-wrap text-sm">{m.body}</p>
            <p className="mt-1 text-xs tabular-nums text-subtle">
              {mine ? 'You' : (m.authorName ?? 'Trainer')} · {formatDateTime(m.createdAt)}
            </p>
          </div>
        )
      })}

      <form action={action} className="space-y-2">
        <input type="hidden" name="checkInId" value={checkInId} />
        <label className="sr-only" htmlFor={`msg-${checkInId}`}>
          Message
        </label>
        <textarea
          id={`msg-${checkInId}`}
          name="body"
          rows={2}
          required
          placeholder={placeholder}
          className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
        />
        <div className="flex flex-wrap items-center gap-3">
          <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Send</MiniSubmit>
          {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        </div>
      </form>
    </div>
  )
}
