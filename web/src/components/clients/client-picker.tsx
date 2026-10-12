'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronRightIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { Input } from '@/components/ui/form'
import { matchesRoster, type RosterOption } from '@/lib/roster-data'

/**
 * Pick a client from the roster: type to narrow, tap to go.
 *
 * Each client is a link (`hrefFor`), so the browser's own navigation, prefetching and
 * open-in-new-tab all work. First used by "New message" (O10); Tasks and assigning a programme
 * are the next callers.
 */
export function ClientPicker({
  clients,
  hrefFor,
  label,
}: {
  clients: RosterOption[]
  hrefFor: (id: string) => string
  /** What picking does, for the search box's accessible name — "Start a conversation with". */
  label: string
}) {
  const [query, setQuery] = useState('')
  const shown = useMemo(
    () => (query.trim() ? clients.filter((c) => matchesRoster(c, query)) : clients),
    [clients, query],
  )

  if (clients.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
        No clients on your roster yet.
      </p>
    )
  }

  return (
    <div>
      <div className="relative">
        <MagnifyingGlassIcon
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
          aria-hidden
        />
        {/* The shared Input: its 16px text is what stops iOS zooming the page on focus. */}
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or email"
          aria-label={`${label}: search clients`}
          autoFocus
          className="pl-9"
        />
      </div>

      {shown.length === 0 ? (
        <p className="mt-3 px-1 text-sm text-muted" role="status">
          No client matches &ldquo;{query.trim()}&rdquo;.
        </p>
      ) : (
        <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto overscroll-contain">
          {shown.map((c) => (
            <li key={c.id}>
              <Link
                href={hrefFor(c.id)}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 active:bg-elevated"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-fg">{c.name}</span>
                  {(c.email || c.isDependent) && (
                    <span className="block truncate text-xs text-muted">
                      {c.isDependent ? 'Family member' : c.email}
                    </span>
                  )}
                </span>
                <ChevronRightIcon className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
