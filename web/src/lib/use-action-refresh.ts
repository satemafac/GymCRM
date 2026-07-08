'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

// Force a client-side RSC re-fetch after a successful server action. revalidatePath
// on its own doesn't always repaint sibling server content rendered in the same view
// (e.g. the client roster after "Set location"); router.refresh() reliably does.
export function useActionRefresh(state: { ok?: string } | undefined) {
  const router = useRouter()
  useEffect(() => {
    if (state?.ok) router.refresh()
  }, [state, router])
}
