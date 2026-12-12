'use client'

import { useActionState, useState } from 'react'
import {
  acceptAllVideoSuggestions,
  acceptSelectedVideoSuggestions,
  type VideoActionState,
} from '@/app/actions/video-suggestions'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useActionSuccess } from '@/lib/use-action-success'
import { useConfirmSubmit } from '@/lib/use-confirm-submit'
import { VideoSuggestionCard, type SuggestionItem } from './video-suggestion-card'

/**
 * The page's cards, with two ways to go faster than one at a time: tick several and add them
 * together, or add every exercise's first clip — in this category, or all of them — in one go
 * ("in case Terrence wants to get them all in quickly"). Either way it is the clip each card
 * shows, added only where the exercise still has no video, and any of them can be changed later
 * on the exercise's page.
 */
export function SuggestionList({ items, total, category }: { items: SuggestionItem[]; total: number; category: string | null }) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [someState, acceptSome] = useActionState<VideoActionState, FormData>(acceptSelectedVideoSuggestions, undefined)
  const [allState, acceptAll] = useActionState<VideoActionState, FormData>(acceptAllVideoSuggestions, undefined)
  useActionRefresh(someState)
  useActionRefresh(allState)
  useActionSuccess(someState?.ok, () => setSelected(new Set()))
  useActionSuccess(allState?.ok, () => setSelected(new Set()))
  const [allRef, gate] = useConfirmSubmit(true)

  const toggle = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const pageIds = items.map((i) => i.suggestion_id)
  const pageAll = pageIds.length > 0 && pageIds.every((id) => selected.has(id))
  const where = category ? ` in ${category}` : ''
  const message = (allState ?? someState) ?? undefined

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSelected(pageAll ? new Set() : new Set(pageIds))}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-sm text-muted transition-colors hover:text-fg"
        >
          {pageAll ? 'Clear this page' : `Select all ${pageIds.length} on this page`}
        </button>
        <form ref={allRef} action={acceptAll} onSubmit={gate.onSubmit}>
          {category && <input type="hidden" name="category" value={category} />}
          <MiniSubmit className="border border-border text-fg hover:border-border-strong">
            {`Use all ${total}${where}`}
          </MiniSubmit>
          <ConfirmDialog
            open={gate.open}
            title={`Add ${total} ${total === 1 ? 'video' : 'videos'}${where}?`}
            message="Each exercise gets the clip its card shows, and only if it still has no video. Clients see them straight away. You can change any of them later on the exercise's page."
            confirmLabel={`Use all ${total}`}
            destructive={false}
            onConfirm={gate.confirm}
            onCancel={gate.cancel}
          />
        </form>
      </div>

      {message?.error && (
        <p role="alert" className="text-sm text-danger">
          {message.error}
        </p>
      )}
      {message?.ok && (
        <p role="status" className="text-sm text-brand">
          {message.ok}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {items.map((item) => (
          <VideoSuggestionCard
            key={item.suggestion_id}
            item={item}
            selected={selected.has(item.suggestion_id)}
            onToggle={() => toggle(item.suggestion_id)}
          />
        ))}
      </div>

      {/* Above the phone's tab bar, so it stays in reach while he scrolls and ticks. */}
      {selected.size > 0 && (
        <form
          action={acceptSome}
          className="fixed inset-x-4 bottom-24 z-20 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-border-strong bg-elevated p-3 shadow-lg lg:bottom-6"
        >
          {[...selected].map((id) => (
            <input key={id} type="hidden" name="suggestionId" value={id} />
          ))}
          <span className="text-sm tabular-nums text-fg">{`${selected.size} selected`}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              Clear
            </button>
            <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">{`Use ${selected.size} selected`}</MiniSubmit>
          </div>
        </form>
      )}
    </>
  )
}
