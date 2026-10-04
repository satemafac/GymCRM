// Turning a trainer's pasted YouTube link into something we can embed.
//
// Terrence asked for the demo to play inside the app rather than throwing the client out to
// YouTube mid-workout (2026-09-07 ¶098, restated in his 2026-09-09 email). YouTube stays the
// host — he accepted the storage-cost argument — so this is purely about the player.
//
// Both links in his library today are the two shapes you would NOT guess first:
//   https://youtu.be/hWrcGjjd9VU              (share link)
//   https://youtube.com/shorts/V5nsKpBvTpU    (a Short — vertical)
// so `watch?v=` is the case that does not actually appear in his data.

export type VideoEmbed = {
  /** The 11-character YouTube id. */
  id: string
  /** Privacy-enhanced embed URL, no related videos at the end. */
  embedUrl: string
  /**
   * Shorts are filmed 9:16. Playing one in a 16:9 frame pillarboxes it into a letterbox with
   * a sliver of video in the middle — which on a phone is most of the screen wasted on black.
   * Half of his links are Shorts, so this is the common case, not the edge case.
   */
  portrait: boolean
}

/**
 * The sandbox for the embed iframe — what YouTube's player may do inside the app.
 *
 * `allow-same-origin` is REQUIRED, and it was missing until 2026-10-04: without it the frame
 * runs with an opaque "null" origin, YouTube's player cannot start, and every demo video was
 * a black box that never played. It shipped that way on 2026-09-17 because the token reads as
 * dangerous. It is dangerous only for a frame from OUR origin, which could then reach into the
 * page and lift its own sandbox. This frame is always youtube-nocookie.com (youtubeEmbed below
 * returns nothing else), so the token lets YouTube keep YouTube's origin and grants it nothing
 * of ours: not our cookies, our storage or our DOM.
 *
 * Still absent, deliberately: `allow-top-navigation` (the player must never navigate a client
 * away from their workout) and `allow-forms`. `verify:video` holds all of this.
 */
export const EMBED_SANDBOX =
  'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox'

/** Video ids are exactly this alphabet; anything else came from a URL we misread. */
const ID = /^[A-Za-z0-9_-]{11}$/

/**
 * The embeddable id in a YouTube URL, or null for anything else.
 *
 * Null is the important return: it means "render a plain link instead". We only ever put a
 * host we recognise inside an iframe. A `video_url` is trainer-authored and rendered to
 * their clients, and an iframe is a much larger surface than an anchor — `isSafeExternalUrl`
 * stops `javascript:`, but it would happily pass `https://anything.example`. An allowlist is
 * the only safe rule for embedding.
 */
export function youtubeEmbed(url: string | null | undefined): VideoEmbed | null {
  if (!url) return null

  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null

  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '')
  let id: string | null = null
  let portrait = false

  if (host === 'youtu.be') {
    // https://youtu.be/<id>
    id = u.pathname.slice(1)
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = u.pathname.split('/').filter(Boolean)
    if (parts[0] === 'shorts') {
      id = parts[1] ?? null
      portrait = true
    } else if (parts[0] === 'embed' || parts[0] === 'v') {
      id = parts[1] ?? null
    } else if (u.pathname === '/watch') {
      id = u.searchParams.get('v')
    }
  }

  if (!id || !ID.test(id)) return null

  // youtube-nocookie.com is YouTube's own privacy-enhanced host: it does not write tracking
  // cookies until the viewer actually plays. This app shows a client their coach's demo —
  // Google does not need a profile of which exercises each of his clients looked at.
  // rel=0 keeps the "up next" grid to the same channel rather than serving a client whatever
  // fitness content the algorithm fancies the moment their coach's video ends.
  return {
    id,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`,
    portrait,
  }
}
