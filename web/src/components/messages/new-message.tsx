'use client'

import { useState } from 'react'
import { PencilSquareIcon } from '@heroicons/react/24/outline'
import { ClientPicker } from '@/components/clients/client-picker'
import type { RosterOption } from '@/lib/roster-data'

/**
 * Start a conversation with any client, from the inbox (O10).
 *
 * Terrence, 2026-10-04: he could only start one from a client's own page, and the inbox listed
 * only threads that already existed. There is no "thread" row to create — a conversation is a
 * client's messages — so starting one is just opening that client's thread, empty and ready to
 * type into. This is the way in.
 */
export function NewMessage({ clients }: { clients: RosterOption[] }) {
  const [open, setOpen] = useState(false)

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="new-message"
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <PencilSquareIcon className="h-4 w-4" aria-hidden />
        New message
      </button>
      {open && (
        <div id="new-message" className="mt-3 rounded-xl border border-border bg-card p-4">
          <ClientPicker
            clients={clients}
            hrefFor={(id) => `/dashboard/messages/${id}`}
            label="Start a conversation with"
          />
        </div>
      )}
    </div>
  )
}
