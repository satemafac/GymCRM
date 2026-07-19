'use client'

import { useEffect, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { cn } from '@/lib/utils'

// Manual "Refresh" + a gentle auto-refresh so new requests / approvals appear without a
// full reload. Polling pauses while the tab is hidden. router.refresh() re-fetches the
// server components but preserves client state (in-progress form selections survive).
export function RefreshControls({ intervalMs = 30000 }: { intervalMs?: number }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    const id = setInterval(tick, intervalMs)
    return () => clearInterval(id)
  }, [router, intervalMs])

  return (
    <button
      type="button"
      onClick={() => startTransition(() => router.refresh())}
      disabled={pending}
      aria-label="Refresh"
      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
    >
      <ArrowPathIcon className={cn('h-4 w-4', pending && 'animate-spin')} />
      Refresh
    </button>
  )
}
