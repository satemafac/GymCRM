'use client'

import { useState, useTransition } from 'react'
import { removeClient } from '@/app/actions/roster'

// Take a client off the roster. Two taps, because it is not undoable from the UI and the
// second tap names the person rather than asking "are you sure?" about nothing in particular.
export function RemoveClient({ clientId, name }: { clientId: string; name: string }) {
  const [, startTransition] = useTransition()
  const [confirming, setConfirming] = useState(false)
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null)

  if (msg?.ok) return <span className="text-xs text-brand">{msg.ok}</span>

  if (!confirming) {
    return (
      <div className="flex flex-col items-end">
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex min-h-11 cursor-pointer items-center px-2 text-xs text-subtle transition-colors hover:text-danger"
        >
          Remove
        </button>
        {msg?.error && <span className="text-xs text-danger">{msg.error}</span>}
      </div>
    )
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() =>
            startTransition(async () => {
              const res = await removeClient(clientId)
              setMsg(res)
              setConfirming(false)
            })
          }
          className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-danger px-3 text-xs text-danger transition-colors hover:bg-danger/10"
        >
          Remove {name}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="inline-flex min-h-11 cursor-pointer items-center px-2 text-xs text-muted transition-colors hover:text-fg"
        >
          Cancel
        </button>
      </div>
      {msg?.error && <span className="text-xs text-danger">{msg.error}</span>}
    </div>
  )
}
