'use client'

import { useEffect } from 'react'

const WANTED = 'width=device-width, initial-scale=1, viewport-fit=cover'

// Re-assert viewport-fit=cover at runtime.
//
// The meta tag is already rendered server-side, but an installed PWA launches from the
// service worker's cached document — and if that copy predates the tag, iOS letterboxes the
// page inside the safe area for the whole session. The visible symptom is a bottom bar
// pinned to the top of a black band instead of the screen edge, because `bottom: 0` is then
// the bottom of an inset layout viewport.
//
// Safari honours viewport changes applied after load, so setting it here fixes that session
// no matter which document version booted the app, and is a no-op when the tag is correct.
export function ViewportFit() {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
    if (!meta) {
      const el = document.createElement('meta')
      el.name = 'viewport'
      el.content = WANTED
      document.head.appendChild(el)
      return
    }
    if (!meta.content.includes('viewport-fit=cover')) {
      meta.content = WANTED
    }
  }, [])

  return null
}
