'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { decideVideoSuggestion, type VideoActionState } from '@/app/actions/video-suggestions'
import { VideoPlayer } from '@/components/exercises/video-player'
import { MiniSubmit } from '@/components/ui/form'
import { youtubeEmbed } from '@/lib/video'
import { videoLink } from '@/lib/youtube'

export type SuggestionItem = {
  suggestion_id: string
  exercise_id: string
  exercise_name: string
  category: string
  video_id: string
  title: string
  channel: string
  duration_seconds: number | null
  portrait: boolean
  /** Clips still waiting for this exercise, this one included. */
  waiting: number
  /** Clips he has already turned down for it. */
  passed: number
}

/** "0:45", "3:07", "1:02:10". */
export function clipLength(seconds: number | null): string | null {
  if (seconds == null) return null
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/**
 * One exercise and the best clip waiting for it (O17). He watches it here, in the app's own
 * player (nothing loads from YouTube until he presses play), then uses it, asks for another, or
 * skips the exercise for now. Nothing reaches a client until he presses "Use this video".
 */
export function VideoSuggestionCard({
  item,
  selected = false,
  onToggle,
}: {
  item: SuggestionItem
  /** Ticked for "Use N selected" (SuggestionList). */
  selected?: boolean
  onToggle?: () => void
}) {
  const [state, action] = useActionState<VideoActionState, FormData>(decideVideoSuggestion, undefined)
  const link = videoLink(item.video_id, item.portrait)
  const embed = youtubeEmbed(link)
  const length = clipLength(item.duration_seconds)
  const more = item.waiting - 1

  return (
    <article className={`space-y-3 rounded-2xl border bg-card p-4 transition-colors ${selected ? 'border-brand' : 'border-border'}`}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="min-w-0 font-medium text-fg">
          <Link
            href={`/dashboard/exercises/${item.exercise_id}`}
            className="underline decoration-border underline-offset-4 transition-colors hover:decoration-brand"
          >
            {item.exercise_name}
          </Link>
        </h2>
        <div className="flex items-center gap-3">
          <span className="text-xs text-subtle">{item.category}</span>
          {onToggle && (
            <label className="-my-2 inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted">
              <input
                type="checkbox"
                checked={selected}
                onChange={onToggle}
                className="h-5 w-5 cursor-pointer accent-brand"
                aria-label={`Select ${item.exercise_name}`}
              />
              Select
            </label>
          )}
        </div>
      </header>

      {embed && <VideoPlayer video={embed} href={link} compact />}

      <div className="space-y-0.5">
        <p className="text-sm text-fg">{item.title}</p>
        <p className="text-xs tabular-nums text-muted">
          {[item.channel, length].filter(Boolean).join(' · ')}
          {more > 0 ? ` · ${more} more waiting` : ''}
          {item.passed > 0 ? ` · ${item.passed} turned down` : ''}
        </p>
      </div>

      {/* Its own fields are hidden inputs; cancelling the reset keeps the rule simple for the
          ticked checkbox above (CLAUDE.md, verify:form-reset). */}
      <form action={action} onReset={(e) => e.preventDefault()} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="suggestionId" value={item.suggestion_id} />
        <MiniSubmit name="decision" value="accept" className="bg-brand text-brand-foreground hover:opacity-90">
          Use this video
        </MiniSubmit>
        <MiniSubmit name="decision" value="another" className="border border-border text-fg hover:border-border-strong">
          {more > 0 ? 'Show another' : 'Not this one'}
        </MiniSubmit>
        <MiniSubmit name="decision" value="skip" className="text-muted hover:text-fg">
          Skip for now
        </MiniSubmit>
        {state?.error && (
          <span role="alert" className="text-sm text-danger">
            {state.error}
          </span>
        )}
      </form>
    </article>
  )
}

/** A skipped exercise, offered again on request. */
export function OfferAgainButton({ suggestionId }: { suggestionId: string }) {
  const [state, action] = useActionState<VideoActionState, FormData>(decideVideoSuggestion, undefined)
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="suggestionId" value={suggestionId} />
      <MiniSubmit name="decision" value="restore" className="border border-border text-fg hover:border-border-strong">
        Offer again
      </MiniSubmit>
      {state?.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
    </form>
  )
}
