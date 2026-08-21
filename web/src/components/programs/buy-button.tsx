'use client'

import { useActionState } from 'react'
import { buyProgram, type ActionState } from '@/app/actions/buy-program'
import { SubmitButton } from '@/components/ui/form'
import { formatMoney } from '@/lib/utils'

// The one button a stranger presses. Names the price, because a checkout button that just says
// "Buy" makes someone find out what they're paying on the next screen.
export function BuyButton({
  programId,
  priceCents,
  currency,
}: {
  programId: string
  priceCents: number
  currency: string
}) {
  const [state, action] = useActionState<ActionState, FormData>(buyProgram, undefined)

  return (
    <form action={action}>
      <input type="hidden" name="programId" value={programId} />
      <SubmitButton>Buy for {formatMoney(priceCents, currency)}</SubmitButton>
      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
    </form>
  )
}
