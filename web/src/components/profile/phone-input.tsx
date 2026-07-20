'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/form'
import { formatPhoneDisplay } from '@/lib/phone'

// Phone field with a live US mask. Controlled so the mask is re-applied on every keystroke,
// including paste and mid-string edits. The stored value is E.164 (canonicalised on the
// server), so the incoming defaultValue is formatted for display before it's shown.
export function PhoneInput({
  defaultValue,
  ...props
}: Omit<React.ComponentProps<'input'>, 'value' | 'onChange' | 'defaultValue' | 'type'> & {
  defaultValue?: string | null
}) {
  const [value, setValue] = useState(() => formatPhoneDisplay(defaultValue?.toString() ?? ''))
  return (
    <Input
      {...props}
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      value={value}
      onChange={(e) => setValue(formatPhoneDisplay(e.target.value))}
    />
  )
}
