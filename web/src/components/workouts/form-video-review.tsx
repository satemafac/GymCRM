'use client'

import { useActionState } from 'react'
import { reviewFormVideo, deleteFormVideo, type ActionState } from '@/app/actions/form-videos'
import { FieldError, MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { formatDateTime } from '@/lib/utils'
import type { FormVideoRow } from '@/lib/form-video-data'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

function Player({ url }: { url: string | null }) {
  if (!url) {
    return (
      <p className="rounded-lg border border-border bg-elevated px-3 py-2 text-xs text-muted">
        This video could not be loaded. Reload the page to get a fresh link.
      </p>
    )
  }
  return (
    // preload="metadata": the poster frame and duration without pulling the whole file, so a
    // trainer opening a workout with six videos doesn't download six videos.
    <video
      src={url}
      controls
      playsInline
      preload="metadata"
      className="w-full rounded-lg bg-black"
    />
  )
}

// One submitted form check, with the trainer's reply box. The reply is required by the
// schema: marking a video answered while saying nothing is worse than leaving it queued.
export function FormVideoReview({ video, canReview }: { video: FormVideoRow; canReview: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(reviewFormVideo, undefined)
  useActionRefresh(state)

  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-fg">{video.exerciseName}</p>
        <span className="text-xs text-subtle">
          {video.clientName ? `${video.clientName} · ` : ''}
          {formatDateTime(video.createdAt)}
        </span>
      </div>

      <div className="mt-2">
        <Player url={video.url} />
      </div>

      {video.clientNote && <p className="mt-2 text-sm text-muted">{video.clientNote}</p>}

      {video.trainerNote ? (
        <div className="mt-3 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-brand">Coach</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-fg">{video.trainerNote}</p>
        </div>
      ) : (
        !canReview && (
          <p className="mt-3 text-xs text-subtle">Waiting on your trainer.</p>
        )
      )}

      {canReview && (
        <form action={action} className="mt-3 space-y-2">
          <input type="hidden" name="id" value={video.id} />
          <textarea
            name="trainerNote"
            rows={3}
            maxLength={4000}
            required
            defaultValue={video.trainerNote ?? ''}
            placeholder="Knee tracks in on rep 3 — widen your stance slightly and drive through the outside of the foot."
            className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
          />
          <FieldError message={state?.error} />
          <div className="flex items-center gap-2">
            <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
              {video.trainerNote ? 'Update feedback' : 'Send feedback'}
            </MiniSubmit>
            {state?.ok && <span className="text-xs text-brand">{state.ok}</span>}
          </div>
        </form>
      )}
    </div>
  )
}

// The client's own view of a video they sent, with the ability to take it back. Withdrawing
// is theirs alone — both the table policy and the storage policy refuse a staff delete,
// because a trainer removing footage a client submitted is not something to build.
export function FormVideoOwn({ video }: { video: FormVideoRow }) {
  const [pending, start] = useTransition()
  const router = useRouter()

  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-fg">{video.exerciseName}</p>
        <span className="text-xs text-subtle">{formatDateTime(video.createdAt)}</span>
      </div>

      <div className="mt-2">
        <Player url={video.url} />
      </div>

      {video.trainerNote ? (
        <div className="mt-3 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-brand">Coach</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-fg">{video.trainerNote}</p>
        </div>
      ) : (
        <p className="mt-3 text-xs text-subtle">Waiting on your trainer.</p>
      )}

      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await deleteFormVideo(video.id)
            router.refresh()
          })
        }
        className="mt-3 min-h-11 cursor-pointer text-xs text-muted transition-colors hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? 'Removing…' : 'Remove this video'}
      </button>
    </div>
  )
}
