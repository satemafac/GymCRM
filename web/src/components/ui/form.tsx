'use client'

import { useFormStatus } from 'react-dom'
import { cn } from '@/lib/utils'

export function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-sm text-muted">
      {children}
    </label>
  )
}

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'w-full rounded-lg border border-border bg-elevated px-3 py-2 text-fg placeholder:text-subtle',
        'outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand',
        className,
      )}
      {...props}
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
      className="w-full rounded-lg bg-brand px-4 py-2 font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
    >
      {pending ? 'Working…' : children}
    </button>
  )
}

// Compact submit for inline action buttons (booking transitions, credit adjust).
export function MiniSubmit({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className={cn(
        'rounded-lg px-3 py-1.5 text-sm font-medium transition-[transform,opacity,background-color,border-color] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100',
        className,
      )}
    >
      {pending ? '…' : children}
    </button>
  )
}
