import { defaultCache } from '@serwist/next/worker'
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist'
import { Serwist } from 'serwist'

// Service worker source. Compiled by @serwist/next to public/sw.js and auto-registered.
declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
  }
}

declare const self: ServiceWorkerGlobalScope

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
})

serwist.addEventListeners()

// --- Web push -------------------------------------------------------------------------
// Payloads are authored by lib/push.ts as { title, body, link, tag }. Everything here is
// defensive: a malformed or empty payload must still surface *something* rather than throw,
// and the browser requires a visible notification for every push (userVisibleOnly).

type PushPayload = { title?: string; body?: string; link?: string; tag?: string }

self.addEventListener('push', (event) => {
  let data: PushPayload = {}
  try {
    data = event.data?.json() ?? {}
  } catch {
    // Fall back to raw text if it wasn't JSON.
    data = { body: event.data?.text() }
  }

  const title = data.title || 'Untapped Potential'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      // Reuse the PWA icon so the notification carries the brand mark.
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.tag || undefined,
      data: { link: data.link || '/dashboard' },
    }),
  )
})

// Tapping a notification focuses an existing app window (navigating it to the link) or opens
// a new one. Reusing a window matters for an installed PWA — a fresh tab per tap is jarring.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = (event.notification.data as { link?: string } | undefined)?.link || '/dashboard'

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of clientList) {
        // Same-origin window already open: focus it and route to the target.
        if ('focus' in client) {
          await client.focus()
          if ('navigate' in client) {
            try {
              await client.navigate(link)
            } catch {
              // Cross-origin or detached — fall through to opening a new window.
            }
          }
          return
        }
      }
      await self.clients.openWindow(link)
    })(),
  )
})
