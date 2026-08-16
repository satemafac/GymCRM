'use client'

import { useOptimistic, useState, useTransition } from 'react'
import { setClientTag } from '@/app/actions/tags'
import type { TagRow } from '@/lib/tag-data'
import { cn } from '@/lib/utils'

// Tag chips on a roster row: tap to attach, tap again to remove.
//
// Optimistic, because tagging is how a trainer sorts a roster and it should feel like ticking
// boxes, not like submitting a form twenty times. useOptimistic (rather than local state) so a
// rejected write snaps back to the server's truth instead of leaving the UI asserting something
// the database never accepted — the failure mode that let RPE look saved while writing nothing.

export function ClientTags({
  clientId,
  clientName,
  allTags,
  attached,
}: {
  clientId: string
  clientName: string
  allTags: TagRow[]
  /** Tag ids currently on this client. */
  attached: string[]
}) {
  const [, startTransition] = useTransition()
  const [optimistic, addOptimistic] = useOptimistic(
    attached,
    (current: string[], change: { tagId: string; next: boolean }) =>
      change.next
        ? [...current, change.tagId]
        : current.filter((id) => id !== change.tagId),
  )
  const [error, setError] = useState<string | null>(null)

  if (allTags.length === 0) return null

  return (
    <div className="mt-2">
      <ul className="flex flex-wrap gap-1.5">
        {allTags.map((tag) => {
          const on = optimistic.includes(tag.id)
          return (
            <li key={tag.id}>
              <button
                type="button"
                aria-pressed={on}
                aria-label={`${on ? 'Remove' : 'Add'} tag ${tag.name} ${on ? 'from' : 'to'} ${clientName}`}
                onClick={() =>
                  startTransition(async () => {
                    setError(null)
                    addOptimistic({ tagId: tag.id, next: !on })
                    const res = await setClientTag(clientId, tag.id, !on)
                    // On failure the optimistic value is discarded when the transition ends,
                    // so the chip returns to whatever the server actually holds.
                    if (res.error) setError(res.error)
                  })
                }
                className={cn(
                  'inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3 text-xs transition-[transform,background-color,border-color] duration-100 ease-out active:scale-[0.97]',
                  on
                    ? 'border-brand bg-brand/15 text-brand'
                    : 'border-border text-subtle hover:border-border-strong hover:text-muted',
                )}
              >
                {tag.name}
              </button>
            </li>
          )
        })}
      </ul>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  )
}
