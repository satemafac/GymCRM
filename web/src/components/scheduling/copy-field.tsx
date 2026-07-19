'use client'

import { useState } from 'react'

// Read-only value with a copy button — used for the iCal subscription URL.
export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex items-center gap-2">
      <input
        readOnly
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        className="min-h-11 w-full truncate rounded-lg border border-border bg-elevated px-3 py-2 text-base text-muted outline-none"
      />
      <button
        type="button"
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
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}
