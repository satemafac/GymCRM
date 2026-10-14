import Link from 'next/link'
import { cn } from '@/lib/utils'

// The trainer's Training area: workouts, the programs built from them, and the library they are
// built from. HubFit keeps the same three side by side (competitor-ux-notes §8, "Training"), and
// Terrence wanted programs "under the workouts area" (O8). One row of tabs across the three
// pages rather than three nav entries — the phone bar is full, and these are one place.
const TABS = [
  { href: '/dashboard/workouts', label: 'Workouts' },
  { href: '/dashboard/programs', label: 'Programs' },
  { href: '/dashboard/library', label: 'Exercise library' },
] as const

export function TrainingTabs({ current }: { current: (typeof TABS)[number]['href'] }) {
  return (
    <nav aria-label="Training" className="-mx-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1 px-1">
        {TABS.map((t) => {
          const active = t.href === current
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
                  active ? 'bg-brand/15 font-medium text-brand' : 'text-muted hover:bg-elevated hover:text-fg',
                )}
              >
                {t.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
