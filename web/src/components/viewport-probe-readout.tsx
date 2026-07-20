'use client'

import { useState, useSyncExternalStore } from 'react'

type Sample = Record<string, string | number | boolean | null>

// sessionStorage isn't readable during SSR, so the server snapshot is null and the browser
// fills it in. useSyncExternalStore is the API for exactly that — reading it in an effect
// would be a synchronous setState on mount, and this screen must not introduce a hydration
// mismatch while diagnosing a first-paint bug.
const EMPTY = '{}'
function subscribe() {
  // The probe writes before this component mounts, so there is nothing to subscribe to.
  return () => {}
}
function readProbe(): string {
  try {
    return sessionStorage.getItem('vp-probe') ?? EMPTY
  } catch {
    return EMPTY
  }
}

export function ViewportProbeReadout() {
  const raw = useSyncExternalStore(subscribe, readProbe, () => EMPTY)
  const [copied, setCopied] = useState(false)

  let samples: Record<string, Sample> | null = null
  try {
    samples = JSON.parse(raw)
  } catch {
    samples = {}
  }

  if (!samples) return <p className="text-sm text-muted">Reading…</p>

  const keys = Object.keys(samples)
  if (keys.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted">
        Nothing captured. The probe records on the first load of an app session — force-quit
        and cold launch, then come back.
      </p>
    )
  }

  const text = JSON.stringify(samples, null, 2)

  return (
    <div className="space-y-3">
      {keys.map((k) => (
        <section key={k} className="rounded-xl border border-border bg-card p-4">
          <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-muted">{k}</h2>
          <dl className="space-y-1">
            {Object.entries(samples[k]).map(([field, value]) => (
              <div key={field} className="flex justify-between gap-3 text-sm">
                <dt className="text-muted">{field}</dt>
                <dd className="tabular-nums text-fg">{String(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}

      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          } catch {
            /* selectable below as a fallback */
          }
        }}
        className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg bg-brand px-4 font-medium text-brand-foreground transition-[transform,opacity] duration-150 active:scale-[0.98]"
      >
        <span aria-live="polite">{copied ? 'Copied' : 'Copy all'}</span>
      </button>

      {/* Selectable fallback for when the clipboard API is unavailable. */}
      <textarea
        readOnly
        value={text}
        aria-label="Raw diagnostic output"
        rows={8}
        className="w-full rounded-lg border border-border bg-elevated px-3 py-2 font-mono text-xs text-muted"
      />
    </div>
  )
}
