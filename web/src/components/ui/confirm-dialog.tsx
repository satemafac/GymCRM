'use client'

import { useEffect, useRef } from 'react'
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'

/** What to ask before a guarded action runs. */
export type ConfirmSpec = {
  /** The question, e.g. "Remove Frederick?" */
  title: string
  /** The consequence, stated plainly. */
  message?: string
  /** Verb for the destructive choice — never "OK". */
  confirmLabel?: string
}

// In-app confirmation, replacing window.confirm.
//
// Built on the native <dialog> with showModal(), which gives us focus trapping, Escape to
// dismiss, inert background and focus restoration from the browser rather than hand-rolled
// listeners — the skill's "prefer system controls" rule, and far less to get wrong.
//
// Apple HIG shape: the title asks the question, the body states the consequence, Cancel is
// the safe default and is focused, and the destructive choice carries the danger tone and
// a verb ("Remove"), never "OK".
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = true,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message?: string
  confirmLabel?: string
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) {
      el.showModal()
      // Focus the non-destructive choice, so a stray Enter cannot destroy anything.
      cancelRef.current?.focus()
    } else if (!open && el.open) {
      el.close()
    }
  }, [open])

  // Escape and backdrop dismissal both route through onCancel so the caller's state stays
  // in step with the element's own open/closed state.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const handleCancel = (e: Event) => {
      e.preventDefault()
      onCancel()
    }
    el.addEventListener('cancel', handleCancel)
    return () => el.removeEventListener('cancel', handleCancel)
  }, [onCancel])

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      aria-describedby={message ? 'confirm-message' : undefined}
      onClick={(e) => {
        // Clicking the backdrop (the dialog element itself, outside its content) dismisses.
        if (e.target === ref.current) onCancel()
      }}
      className="app-material m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-white/[0.08] bg-card/90 p-0 text-fg shadow-2xl backdrop-blur-xl motion-safe:animate-[dialog-in_260ms_cubic-bezier(0.22,1,0.36,1)] backdrop:bg-black/60 backdrop:backdrop-blur-sm motion-safe:backdrop:animate-[scrim-in_260ms_ease-out]"
    >
      <div className="p-5">
        <div className="flex gap-3">
          {destructive && (
            <span
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger/15"
              aria-hidden
            >
              <ExclamationTriangleIcon className="h-5 w-5 text-danger" />
            </span>
          )}
          <div className="min-w-0">
            <h2 id="confirm-title" className="text-base font-medium text-fg">
              {title}
            </h2>
            {message && (
              <p id="confirm-message" className="mt-1 text-sm text-muted">
                {message}
              </p>
            )}
          </div>
        </div>

        {/* DOM order is [confirm, Cancel] to match the phone layout, where the destructive
            action sits on top (iOS convention, and out of easy thumb reach) — so tab order
            follows visual order on the platform this is actually used on. Desktop reverses
            the row so Cancel lands on the left, the convention there. */}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <button
            type="button"
            onClick={onConfirm}
            className={`inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-4 text-sm font-medium transition-[transform,opacity] duration-150 active:scale-[0.98] ${
              destructive
                ? 'bg-danger text-fg hover:opacity-90'
                : 'bg-brand text-brand-foreground hover:opacity-90'
            }`}
          >
            {confirmLabel}
          </button>
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-border px-4 text-sm font-medium text-muted transition-colors hover:border-border-strong hover:text-fg"
          >
            Cancel
          </button>
        </div>
      </div>
    </dialog>
  )
}
