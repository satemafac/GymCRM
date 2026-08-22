'use client'

import { useActionState } from 'react'
import { updatePolicies, type ActionState } from '@/app/actions/tenant'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'

// The two numbers that decide who keeps a credit. Both were previously set only by the
// seeder and editable nowhere, which meant the cancellation window on production was
// whatever the seed happened to say.
export function PoliciesForm({
  cancellationWindowHours,
  creditValidityDays,
}: {
  cancellationWindowHours: number
  creditValidityDays: number
}) {
  const [state, action] = useActionState<ActionState, FormData>(updatePolicies, undefined)

  return (
    <form action={action} className="space-y-5">
      <h2 className="text-lg font-medium text-fg">Policies</h2>

      <div>
        <Label htmlFor="cancellationWindowHours">Cancellation window (hours)</Label>
        <Input
          id="cancellationWindowHours"
          name="cancellationWindowHours"
          type="number"
          inputMode="numeric"
          min={0}
          max={336}
          required
          defaultValue={cancellationWindowHours}
          className="tabular-nums"
        />
        <p className="mt-1 text-xs text-subtle">
          Cancel later than this and the session is used up.
        </p>
      </div>

      <div>
        <Label htmlFor="creditValidityDays">Sessions expire after (days)</Label>
        <Input
          id="creditValidityDays"
          name="creditValidityDays"
          type="number"
          inputMode="numeric"
          min={1}
          max={3650}
          required
          defaultValue={creditValidityDays}
          className="tabular-nums"
        />
        <p className="mt-1 text-xs text-subtle">
          Applies to one-off packages. Sessions never expire while a client is on an active
          membership — cancelling starts the clock from that day. A package can override this
          with its own validity.
        </p>
      </div>

      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <SubmitButton>Save policies</SubmitButton>
    </form>
  )
}
