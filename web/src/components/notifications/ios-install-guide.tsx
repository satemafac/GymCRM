'use client'

import { useSyncExternalStore } from 'react'
import { readBrowserEnv, resolveIosInstall, type IosInstall } from '@/lib/ios-install'

// How to install on an iPhone — written for someone who has never heard the words "PWA".
//
// This exists because iOS makes the whole thing invisible. Safari never fires
// `beforeinstallprompt`, so there is no button we can offer and no prompt Apple will show;
// Add to Home Screen is a manual gesture buried in the Share sheet. And it isn't cosmetic:
// **iOS only delivers web push to an app on the Home Screen**, so until someone does this by
// hand, notifications simply never arrive. Before this, `PushToggle` detected the missing
// PushManager and rendered nothing at all — a silent dead end on the exact screen where a
// client goes to turn notifications on.
//
// So: name the reward first ("get reminders"), then three steps, each naming a control the
// user can actually see, with the real glyphs drawn beside them.

/** The iOS Share glyph — a box with an arrow leaving the top. What they tap in step 1. */
function ShareIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden>
      <path d="M12 3v12" strokeLinecap="round" />
      <path d="M8.5 6.5 12 3l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M8 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** The "Add to Home Screen" row's glyph — a square with a plus. What they tap in step 2. */
function AddToHomeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" strokeLinecap="round" />
    </svg>
  )
}

// The device does not change mid-session, so this is a store with one value and no
// subscribers. useSyncExternalStore rather than an effect: reading the UA during render is
// impure, and a setState in an effect is what the React compiler rightly rejects (the same
// rule the rest timer ran into). The result is cached because getSnapshot must return a
// referentially stable value or React re-renders forever.
const HIDDEN: IosInstall = { show: false }
let cached: IosInstall | null = null
const subscribe = () => () => {}
const getSnapshot = (): IosInstall => (cached ??= resolveIosInstall(readBrowserEnv()))
const getServerSnapshot = (): IosInstall => HIDDEN

export function IosInstallGuide() {
  const platform = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  if (!platform.show) return null

  const steps = platform.needsSafari
    ? [
        {
          icon: null,
          body: (
            <>
              Open this page in <strong className="font-medium text-fg">Safari</strong>. Only
              Safari can add it to your Home Screen.
            </>
          ),
        },
        {
          icon: <ShareIcon className="h-5 w-5 text-brand" />,
          body: (
            <>
              Tap the <strong className="font-medium text-fg">Share</strong> button — the square
              with an arrow, {platform.sharePosition}.
            </>
          ),
        },
        {
          icon: <AddToHomeIcon className="h-5 w-5 text-brand" />,
          body: (
            <>
              Scroll down and tap{' '}
              <strong className="font-medium text-fg">Add to Home Screen</strong>, then{' '}
              <strong className="font-medium text-fg">Add</strong>.
            </>
          ),
        },
      ]
    : [
        {
          icon: <ShareIcon className="h-5 w-5 text-brand" />,
          body: (
            <>
              Tap the <strong className="font-medium text-fg">Share</strong> button — the square
              with an arrow, {platform.sharePosition}.
            </>
          ),
        },
        {
          icon: <AddToHomeIcon className="h-5 w-5 text-brand" />,
          body: (
            <>
              Scroll down and tap{' '}
              <strong className="font-medium text-fg">Add to Home Screen</strong>.
            </>
          ),
        },
        {
          icon: null,
          body: (
            <>
              Tap <strong className="font-medium text-fg">Add</strong>, then open{' '}
              <strong className="font-medium text-fg">Untapped</strong> from your Home Screen.
            </>
          ),
        },
      ]

  return (
    <section className="rounded-xl border border-brand/30 bg-card p-4">
      <h3 className="text-sm font-medium text-fg">Turn on reminders</h3>
      {/* The reason, in the user's terms. Not "install a PWA" — what they get, and the one
          fact that makes the extra steps make sense. */}
      <p className="mt-1 text-xs text-subtle">
        iPhone only sends notifications from apps on your Home Screen. Add Untapped once and
        you&rsquo;ll get session reminders and replies from your trainer.
      </p>

      <ol className="mt-3 space-y-2">
        {steps.map((step, i) => (
          <li
            key={i}
            className="flex items-center gap-3 rounded-lg border border-border bg-elevated px-3 py-2.5"
          >
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-medium tabular-nums text-brand-foreground">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1 text-xs text-muted">{step.body}</span>
            {step.icon && <span className="shrink-0">{step.icon}</span>}
          </li>
        ))}
      </ol>

      <p className="mt-3 text-xs text-subtle">
        It takes about ten seconds, and the app opens full-screen afterwards.
      </p>
    </section>
  )
}
