/* eslint-disable @next/next/no-img-element */
import { cn } from '@/lib/utils'

// next/image can't be used here: these are time-limited signed URLs from a private bucket,
// so the optimiser would cache a link that expires. A plain <img> with explicit sizing is
// the honest choice — same call the check-in progress photos make.

const SIZES = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-12 w-12 text-sm',
  lg: 'h-20 w-20 text-lg',
} as const

// First letters of the first two words — "Delina Client" -> "DC". The stable fallback when
// there's no photo, and never an empty grey circle.
function initials(name: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase()
}

export function Avatar({
  url,
  name,
  size = 'md',
}: {
  url: string | null
  name: string | null
  size?: keyof typeof SIZES
}) {
  if (url) {
    return (
      <img
        src={url}
        alt={name ? `${name}'s photo` : 'Profile photo'}
        className={cn('shrink-0 rounded-full border border-border object-cover', SIZES[size])}
      />
    )
  }
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-elevated font-medium text-muted',
        SIZES[size],
      )}
      aria-label={name ? `${name}, no photo` : 'No photo'}
    >
      {initials(name)}
    </span>
  )
}
