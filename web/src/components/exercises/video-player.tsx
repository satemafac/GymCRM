'use client'

import { useState } from 'react'
import { PlayCircleIcon } from '@heroicons/react/24/solid'
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline'
import { EMBED_SANDBOX, type VideoEmbed } from '@/lib/video'
import { cn } from '@/lib/utils'

/**
 * The demo video, playing inside the app.
 *
 * Terrence's ask: "have the video play inside the app so you're not being pushed to YouTube"
 * (2026-09-07 ¶098). Before this the How-to tab had a link that ejected the client to the
 * YouTube app mid-workout, which on a phone means losing your place in the logger.
 *
 * The iframe is NOT rendered until the client taps play. Two reasons, and the second is the
 * one that decided it:
 *
 *   1. An exercise page is opened constantly during a session. Loading a third-party player
 *      every time — several hundred KB before anyone asks to watch anything — is the kind of
 *      thing that makes an app feel slow in a gym with bad signal.
 *   2. An iframe on render tells Google which exercises each of this trainer's clients looks
 *      at, whether or not they watch. That is health-adjacent behavioural data about people
 *      who never chose to share it. Deferring the frame means Google hears nothing until a
 *      client decides to press play.
 *
 * No thumbnail for the same reason — fetching one from i.ytimg.com would re-introduce the
 * request this avoids. The muscle map above is already the visual on this screen; this is a
 * control, and it should look like one.
 */
export function VideoPlayer({
  video,
  href,
  compact = false,
}: {
  video: VideoEmbed
  href: string
  /**
   * A list of them (suggested videos): an upright clip smaller, so a phone shows more than one card
   * at a time. Not below 13rem (208px): YouTube's player will not play in a frame under 200 × 200,
   * and at 11rem it stayed blank.
   */
  compact?: boolean
}) {
  const [playing, setPlaying] = useState(false)

  return (
    <div className="space-y-2">
      <div
        className={cn(
          'relative overflow-hidden rounded-xl border border-border bg-elevated',
          // A Short is 9:16. Half his library's links are Shorts, and forcing one into a
          // 16:9 box leaves a sliver of video in a sea of black on a phone.
          video.portrait ? cn('mx-auto aspect-[9/16]', compact ? 'w-full max-w-[13rem]' : 'max-w-xs') : 'aspect-video',
        )}
      >
        {playing ? (
          <iframe
            src={`${video.embedUrl}&autoplay=1`}
            title="Exercise demo"
            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share"
            // The player may run, keep YouTube's own origin and go fullscreen — and must not be
            // able to navigate the client away from their workout. Why allow-same-origin is
            // required and safe here (its absence kept every video black): see EMBED_SANDBOX.
            sandbox={EMBED_SANDBOX}
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            className="absolute inset-0 h-full w-full"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label="Play the demo video"
            className="group absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-2 transition-colors hover:bg-card active:bg-card"
          >
            <PlayCircleIcon className="h-14 w-14 text-brand transition-transform duration-100 ease-out group-active:scale-95" />
            <span className="text-sm text-muted">Play the demo</span>
          </button>
        )}
      </div>

      {/* Still offered, quietly. Some people would rather watch it in the YouTube app —
          bigger controls, captions, playback speed — and taking the choice away to make a
          point about embedding would be worse than the problem it solves. */}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 text-xs text-muted transition-colors hover:text-fg"
      >
        Open on YouTube
        <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" aria-hidden />
      </a>
    </div>
  )
}
