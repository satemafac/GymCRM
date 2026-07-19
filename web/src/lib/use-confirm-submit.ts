'use client'

import { useCallback, useRef, useState } from 'react'

// Gate a form submission behind a confirmation dialog.
//
// The submit button stays a real type="submit" rather than becoming a button that
// programmatically submits, because useFormStatus() only reports pending state for a
// genuine submit inside the form. So we intercept the submit event, cancel it, show the
// dialog, and re-submit once the user confirms.
export function useConfirmSubmit(enabled: boolean) {
  const formRef = useRef<HTMLFormElement>(null)
  const confirmed = useRef(false)
  const [open, setOpen] = useState(false)

  const onSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      if (!enabled) return
      if (confirmed.current) {
        // The re-submit after confirming. Clear the latch so the next click asks again.
        confirmed.current = false
        return
      }
      e.preventDefault()
      setOpen(true)
    },
    [enabled],
  )

  const confirm = useCallback(() => {
    confirmed.current = true
    setOpen(false)
    formRef.current?.requestSubmit()
  }, [])

  const cancel = useCallback(() => setOpen(false), [])

  // Returned positionally (like useState) rather than as one object: react-hooks/refs
  // flags member access on a hook result that contains a ref, even when only the ref
  // object — never .current — is read during render.
  return [formRef, { open, onSubmit, confirm, cancel }] as const
}
