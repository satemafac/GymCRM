'use client'

import { useActionState, useState } from 'react'
import { createInvites, type ActionState } from '@/app/actions/invitations'
import { Label, FieldError, SubmitButton, Select, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'

/**
 * Inviting people in. One address or a pasted list, client or trainer.
 *
 * Two changes on 2026-09-17, both in service of the trainer running his own environment:
 *
 * 1. A LIST, not one address. He moves his roster across from Acuity by hand — his own call,
 *    made on the 2026-09-07 call after talking himself out of an import — and one-at-a-time
 *    is the opposite of "we don't enter your data".
 *
 * 2. The ROLE is selectable. `inviteSchema` and `accept_invitation` have always handled
 *    'trainer'; this form hardcoded `value="client"` in a hidden input, so the capability
 *    existed and was unreachable. Exposing it does two jobs at once: it lets us support him
 *    from inside his own tenant, under the same RLS as everyone else and revocable by him —
 *    rather than through a platform back door — and it covers the second trainer he already
 *    said he wants when he leaves Frederick (¶038-039).
 */
export function InviteClientForm() {
  const [state, action] = useActionState<ActionState, FormData>(createInvites, undefined)
  const [role, setRole] = useState('client')
  useActionRefresh(state)

  return (
    <form action={action} className="space-y-3">
      <div>
        <Label htmlFor="invite-emails">Email addresses</Label>
        <textarea
          id="invite-emails"
          name="emails"
          rows={3}
          required
          placeholder={'dean@email.com\nsarah@email.com, karl@email.com'}
          className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
        />
        <p className="mt-1 text-xs text-subtle">
          One per line, or separated by commas — paste straight from a spreadsheet or your
          contacts. Anyone already on your roster is skipped.
        </p>
      </div>

      <div>
        <Label htmlFor="invite-role">Joining as</Label>
        <Select
          id="invite-role"
          name="role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className={selectClass}
        >
          <option value="client">Client</option>
          <option value="trainer">Trainer — full access to your workspace</option>
        </Select>
        {/* Said plainly, because it is not obvious from a dropdown and it is not reversible
            by accident: a trainer sees every client, every balance and every payment. */}
        {role === 'trainer' && (
          <p className="mt-1 text-xs text-warning">
            A trainer can see and change everything in your workspace — every client, balance
            and payment. Remove them from the roster to revoke it.
          </p>
        )}
      </div>

      <SubmitButton>Send invites</SubmitButton>
      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
    </form>
  )
}
