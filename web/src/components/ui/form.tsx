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
 * A controlled <select> that keeps its choice through React's form reset. Use it for every
 * select that has a `value` (verify:form-reset fails on a bare one).
 *
 * React 19 resets a <form action> once its action has run, refused or not, by calling the
 * form's own reset() at the end of the commit — after it has written every field. A controlled
 * input or textarea comes through, because React keeps its default in step with its value; a
 * select's default it never touches, so it falls back to its first option while state still
 * holds the choice, and the next submit posts what it shows. On 2026-10-25 a refused rename
 * left an exercise's category reading "Upper Body", one Save away from re-filing it there.
 * Keeping each option's default in step means the reset lands on the current choice.
 */
export function Select({
  value,
  ...props
}: Omit<React.ComponentProps<'select'>, 'value' | 'defaultValue'> & { value: string | number }) {
  const ref = useRef<HTMLSelectElement>(null)
  // After every render, not just a new value: the options can change under the same value.
  useLayoutEffect(() => {
    for (const option of ref.current?.options ?? []) option.defaultSelected = option.value === String(value)
  })
  return <select {...props} ref={ref} value={value} />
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
