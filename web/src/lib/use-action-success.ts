'use client'

import { useEffect, useRef } from 'react'

// Run a callback each time a server action reports success — closing the form it was
// submitted from, clearing a draft, and so on.
//
// The callback is held in a ref so the effect keys only off the result string. An inline
// closure is a new function on every render, so depending on it directly would re-fire the
// effect forever.
export function useActionSuccess(ok: string | undefined, onSuccess: () => void) {
  const cb = useRef(onSuccess)
  useEffect(() => {
    cb.current = onSuccess
  }, [onSuccess])
  useEffect(() => {
    if (ok) cb.current()
  }, [ok])
}
