'use client'

import { useState } from 'react'

// Read-only value with a copy button — used for the iCal subscription URL.
export function CopyField({
  value,
  label = 'Calendar subscription URL',
}: {
  value: string
  /** Accessible name for the field. Without it a screen reader announces an anonymous
      text box holding an opaque URL, with no way to tell what it is. */
  label?: string
}) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex items-center gap-2">
      <input
        readOnly
        value={value}
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        className="min-h-11 w-full truncate rounded-lg border border-border bg-elevated px-3 py-2 text-base text-muted outline-none"
      />
      <button
        type="button"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          } catch {
            /* clipboard unavailable — the field is selectable as a fallback */
          }
        }}
        className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg border border-border px-3 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
      >
        {/* aria-live so the confirmation is announced, not just seen. */}
        <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  )
}
