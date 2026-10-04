'use client'

import { useActionState } from 'react'
import { updatePolicies, type ActionState } from '@/app/actions/tenant'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'

// What saving a number does to the client agreement, said where the number is changed. A
// trainer tidying a setting should not discover from his clients that he re-asked all of them
// — nor believe the agreement follows a number it doesn't quote.
function AgreementNote({ quoted, what }: { quoted: boolean; what: string }) {
  return quoted ? (
    <p className="mt-1 text-xs text-subtle">
      Your agreement quotes this, so changing it asks every client to agree again.
    </p>
  ) : (
    <p className="mt-1 text-xs text-warning">
      Your agreement doesn&rsquo;t quote this number. If its wording mentions {what}, update the
      wording to match.
    </p>
  )
}

// The two numbers that decide who keeps a credit. Both were previously set only by the
// seeder and editable nowhere, which meant the cancellation window on production was
// whatever the seed happened to say.
export function PoliciesForm({
  cancellationWindowHours,
  creditValidityDays,
  agreement,
}: {
  cancellationWindowHours: number
  creditValidityDays: number
  /** Which numbers the client agreement quotes — null when there is no agreement. */
  agreement: { cancelWindow: boolean; validity: boolean } | null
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
        {agreement && <AgreementNote quoted={agreement.cancelWindow} what="a cancellation window" />}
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
        {agreement && <AgreementNote quoted={agreement.validity} what="when sessions expire" />}
      </div>

      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <SubmitButton>Save policies</SubmitButton>
    </form>
  )
}
