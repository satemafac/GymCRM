import type { ReactNode } from 'react'

// A destination that exists in navigation but isn't built yet.
//
// HIG's rule for unavailable destinations is to explain, not to silently hide — a tab that
// vanishes and reappears between releases is more confusing than one that says what is
// coming. This states what the screen will do and what to do meanwhile, so it reads as a
// roadmap rather than a dead end.
export function ComingSoon({
  title,
  description,
  meanwhile,
  icon,
}: {
  title: string
  description: string
  meanwhile?: ReactNode
  icon?: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6 sm:p-10">
      <div className="mx-auto max-w-md text-center">
        {icon && (
          <span
            className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-muted"
            aria-hidden
          >
            {icon}
          </span>
        )}
        <h2 className="text-lg font-medium text-fg">{title}</h2>
        <p className="mt-2 text-sm text-muted">{description}</p>
        {meanwhile && <div className="mt-4 text-sm text-muted">{meanwhile}</div>}
        <p className="mt-5 text-xs uppercase tracking-wide text-subtle">Coming in the next update</p>
      </div>
    </section>
  )
}
