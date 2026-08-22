'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { VideoCameraIcon } from '@heroicons/react/24/outline'
import { createClient } from '@/lib/supabase/client'
import { confirmFormVideo, startFormVideoUpload } from '@/app/actions/form-videos'
import {
  FORM_VIDEO_BUCKET,
  FORM_VIDEO_MAX_BYTES,
  FORM_VIDEO_MIME_TYPES,
} from '@/lib/form-video-data'

type Phase = 'idle' | 'uploading' | 'done' | 'error'

// Film a set, send it to the trainer.
//
// The app's ONLY browser-direct upload, and it has to be: every other uploader posts a File
// through a server action, which is capped at 3 MB, and a few seconds of phone video is
// bigger than that. So the server mints a signed token deciding WHERE the object goes, and
// the browser PUTs the bytes at storage directly.
//
// Deliberately NOT offline-tolerant. The offline outbox stores JSON payloads in IndexedDB and
// replays them through server actions; it cannot carry a hundred megabytes of blob. Telling
// someone their video is "saved, syncing…" when nothing is queued is exactly the failure this
// codebase already learned the hard way, so with no signal this says so and asks them to try
// on wifi. That is the honest answer, and it is what the category's worst reviews are about.
export function FormVideoUpload({
  assignmentId,
  templateItemId,
  exerciseName,
}: {
  assignmentId: string
  templateItemId: string | null
  exerciseName: string
}) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [message, setMessage] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Clear immediately so picking the same file twice still fires a change event.
    e.target.value = ''
    if (!file) return

    if (!navigator.onLine) {
      setPhase('error')
      setMessage('You are offline. Videos need a connection — try again on wifi.')
      return
    }
    if (file.size > FORM_VIDEO_MAX_BYTES) {
      setPhase('error')
      setMessage('That video is over 100 MB. Film a single set, around 30 seconds.')
      return
    }
    // iOS hands back video/quicktime; Android mp4 or webm. Anything else the bucket rejects
    // anyway, so fail here with a sentence rather than there with a 400.
    if (!FORM_VIDEO_MIME_TYPES.includes(file.type as (typeof FORM_VIDEO_MIME_TYPES)[number])) {
      setPhase('error')
      setMessage('That file is not a video we can play. MP4 or a clip from your camera works.')
      return
    }

    setPhase('uploading')
    setProgress(0)
    setMessage(null)

    const started = await startFormVideoUpload({
      assignmentId,
      templateItemId,
      exerciseName,
      contentType: file.type,
      sizeBytes: file.size,
    })
    if (started.error || !started.id || !started.path || !started.token) {
      setPhase('error')
      setMessage(started.error ?? 'Could not start the upload.')
      return
    }

    // Indeterminate-but-moving: uploadToSignedUrl gives no progress events, and a bar frozen
    // at 0% for ninety seconds on gym wifi reads as a hang. Creeps toward 90 and only the
    // real completion takes it to 100, so it never claims to be finished before it is.
    const creep = setInterval(() => setProgress((p) => (p < 90 ? p + 2 : p)), 400)
    try {
      const supabase = createClient()
      const { error: upErr } = await supabase.storage
        .from(FORM_VIDEO_BUCKET)
        .uploadToSignedUrl(started.path, started.token, file, { contentType: file.type })
      if (upErr) throw new Error(upErr.message)

      const confirmed = await confirmFormVideo(started.id)
      if (confirmed.error) throw new Error(confirmed.error)

      setProgress(100)
      setPhase('done')
      setMessage('Sent to your trainer.')
      router.refresh()
    } catch (err) {
      setPhase('error')
      setMessage(err instanceof Error ? err.message : 'Upload failed. Try again.')
    } finally {
      clearInterval(creep)
    }
  }

  return (
    <div className="mt-3">
      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        capture="environment"
        onChange={pick}
        className="sr-only"
        aria-label={`Send a form check video for ${exerciseName}`}
      />
      <button
        type="button"
        disabled={phase === 'uploading'}
        onClick={() => inputRef.current?.click()}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted transition-[transform,color,border-color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100"
      >
        <VideoCameraIcon className="h-4 w-4" aria-hidden />
        {phase === 'uploading' ? 'Sending…' : 'Send a form check'}
      </button>

      {phase === 'uploading' && (
        <div
          className="mt-2 h-1 w-full overflow-hidden rounded-full bg-elevated"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Upload progress"
        >
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
      {message && (
        <p className={`mt-2 text-xs ${phase === 'error' ? 'text-danger' : 'text-brand'}`}>
          {message}
        </p>
      )}
    </div>
  )
}
