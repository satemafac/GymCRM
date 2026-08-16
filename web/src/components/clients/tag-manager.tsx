'use client'

import { useActionState, useState } from 'react'
import { TrashIcon } from '@heroicons/react/24/outline'
import { createTag, deleteTag, type ActionState } from '@/app/actions/tags'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { Input, MiniSubmit } from '@/components/ui/form'
import type { TagRow } from '@/lib/tag-data'

// The tenant's tags, with the size of each segment.
//
// The count is the point. "Frederick 12" tells the trainer what a mass email would actually
// reach before they write it — without it this is a glossary rather than a planning tool.

function DeleteTag({ tag }: { tag: TagRow }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteTag, undefined)
  useActionRefresh(state)
  const [confirming, setConfirming] = useState(false)

  // Deleting a tag silently un-tags every client carrying it, and there is no undo — so when
  // it would actually cost something, say how much and make them say it twice.
  if (confirming) {
    return (
      <form action={action} className="flex items-center gap-1">
        <input type="hidden" name="tagId" value={tag.id} />
        <MiniSubmit className="border border-danger text-danger hover:bg-danger/10">
          Delete
        </MiniSubmit>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-xs text-muted transition-colors hover:text-fg"
        >
          Cancel
        </button>
      </form>
    )
  }

  return (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      aria-label={`Delete tag ${tag.name}`}
      title={
        tag.clientCount > 0
          ? `Delete "${tag.name}" — it will be removed from ${tag.clientCount} client${tag.clientCount === 1 ? '' : 's'}`
          : `Delete "${tag.name}"`
      }
      className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-subtle transition-colors hover:text-danger"
    >
      <TrashIcon className="h-4 w-4" aria-hidden />
    </button>
  )
}

export function TagManager({ tags }: { tags: TagRow[] }) {
  const [state, action] = useActionState<ActionState, FormData>(createTag, undefined)
  useActionRefresh(state)

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <header className="mb-3">
        <h2 className="text-lg font-medium text-fg">Tags</h2>
        <p className="mt-1 text-sm text-muted">
          Group clients by location, programme, or anything else — then email a whole group at
          once. Only you can see these.
        </p>
      </header>

      <form action={action} className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <label className="sr-only" htmlFor="tag-name">
            New tag name
          </label>
          <Input id="tag-name" name="name" placeholder="Frederick" maxLength={40} required />
        </div>
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Add</MiniSubmit>
      </form>
      {state?.error && <p className="mt-2 text-xs text-danger">{state.error}</p>}

      {tags.length === 0 ? (
        <p className="mt-4 text-sm text-subtle">
          No tags yet. Add one above, then tag clients on the roster below.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {tags.map((tag) => (
            <li
              key={tag.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-3 py-2"
            >
              <span className="min-w-0 truncate text-sm text-fg">{tag.name}</span>
              <div className="flex shrink-0 items-center gap-1">
                <span className="text-xs tabular-nums text-muted">
                  {tag.clientCount} client{tag.clientCount === 1 ? '' : 's'}
                </span>
                <DeleteTag tag={tag} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
