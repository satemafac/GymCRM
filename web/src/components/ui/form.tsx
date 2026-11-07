'use client'

import { useLayoutEffect, useRef } from 'react'
import { useFormStatus } from 'react-dom'
import { cn } from '@/lib/utils'

export function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-sm text-muted">
      {children}
    </label>
  )
}

// min-h-11 = 44px, Apple's minimum touch target. text-base (16px) is not cosmetic:
// iOS zooms the whole page when you focus an input smaller than 16px.
export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'w-full min-h-11 rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle',
        'outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand',
        className,
      )}
      {...props}
    />
  )
}

// Shared select styling. Same rules as Input — selects were 39px and 14px.
export const selectClass =
  'w-full min-h-11 cursor-pointer rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand'

/**
 * A <select> that keeps its choice through React's form reset. Every select in the app is this
 * one — controlled (`value`) or not (`defaultValue`); verify:form-reset fails on a bare one.
 *
 * React 19 resets a <form action> once its action has run, saved or refused, by calling the
 * form's own reset() at the end of the commit. reset() puts a select back on whichever option is
 * marked as its default — and React sets that mark once, from the server's HTML, and never moves
 * it. Inputs, textareas and checkboxes do not have the problem: React updates their defaults
 * when new ones arrive. Two ways it bit:
 *   - controlled: a refused rename on 2026-10-25 left an exercise's category reading "Upper
 *     Body" while state still held the real choice, one Save from re-filing it there;
 *   - uncontrolled: on 2026-11-07 a client's "Trains" dropdown, changed to Hybrid and saved,
 *     jumped back to In-person — saved in the database, wrong on screen until a reload, and a
 *     second Save would have put the old value back.
 * So the mark follows the choice: after every render when controlled, and on every change when
 * not. The reset then lands where the person left it, which is also what was just saved.
 */
type SelectProps = Omit<React.ComponentProps<'select'>, 'value' | 'defaultValue'> &
  ({ value: string | number; defaultValue?: never } | { value?: never; defaultValue?: string | number })

export function Select({ value, defaultValue, onChange, ...props }: SelectProps) {
  const ref = useRef<HTMLSelectElement>(null)
  // Controlled: after every render, not just a new value — the options can change under it.
  useLayoutEffect(() => {
    if (value === undefined) return
    for (const option of ref.current?.options ?? []) option.defaultSelected = option.value === String(value)
  })
  return (
    <select
      {...props}
      ref={ref}
      {...(value !== undefined ? { value } : { defaultValue })}
      onChange={(e) => {
        // Uncontrolled: a change renders nothing, so mark the chosen option here. Setting the
        // mark does not move the current selection; it only says where a reset should land.
        if (value === undefined) for (const option of e.currentTarget.options) option.defaultSelected = option.selected
        onChange?.(e)
      }}
    />
  )
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return <p className="mt-2 text-sm text-danger">{message}</p>
}

export function SubmitButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg bg-brand px-4 py-2 font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100"
    >
      {pending ? 'Working…' : children}
    </button>
  )
}

// Compact submit for inline action buttons (booking transitions, credit adjust).
export function MiniSubmit({
  children,
  className,
  formAction,
  name,
  value,
  disabled,
  formNoValidate,
}: {
  children: React.ReactNode
  className?: string
  /** Route THIS button to a different action than its form's — e.g. the workout builder's
   *  "Add to library and workout", which submits the same sets and reps to a create path. */
  formAction?: (formData: FormData) => void
  /** Several buttons, one form: the clicked one's name=value rides along in the FormData
   *  (e.g. a program's Save / Put on sale), and only that one shows the ellipsis. */
  name?: string
  value?: string
  disabled?: boolean
  /** Skip the browser's required/pattern checks — for a button that ignores the fields. */
  formNoValidate?: boolean
}) {
  const { pending, data } = useFormStatus()
  // Every button in the form is disabled while it submits; only the one that was clicked
  // says so, or "Save" and "Put on sale" would both turn into "…".
  const mine = !name || data?.get(name) === value
  return (
    <button
      type="submit"
      formAction={formAction}
      name={name}
      value={value}
      formNoValidate={formNoValidate}
      disabled={pending || disabled}
      className={cn(
        'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium',
        'transition-[transform,opacity,background-color,border-color] duration-150 active:scale-[0.98]',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        className,
      )}
    >
      {pending && mine ? '…' : children}
    </button>
  )
}
