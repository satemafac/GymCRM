'use client'

import { useActionState, useState } from 'react'
import { updateBusiness, type ActionState } from '@/app/actions/tenant'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'

export function BusinessForm({
  name,
  bio,
  waiverText,
  waiverDraft,
  agreementTitle,
  waiverVersion,
  acceptedCount,
  clientCount,
}: {
  name: string
  bio: string | null
  waiverText: string | null
  /** Offered when no agreement exists yet, so the trainer edits a draft rather than a blank box. */
  waiverDraft: string
  /** "<Business> Client Membership Agreement" — derived from the tenant, never hardcoded. */
  agreementTitle: string
  waiverVersion: number
  acceptedCount: number
  clientCount: number
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateBusiness, undefined)
  const [waiver, setWaiver] = useState(waiverText ?? '')

  return (
    <form action={action} className="space-y-5">
      <div>
        <Label htmlFor="name">Business name</Label>
        <Input id="name" name="name" defaultValue={name} required maxLength={120} />
      </div>

      <div>
        <Label htmlFor="bio">About your coaching</Label>
        <textarea
          id="bio"
          name="bio"
          rows={5}
          maxLength={2000}
          defaultValue={bio ?? ''}
          placeholder="Certified strength coach in Frederick, MD. I work with busy adults who want to get strong, move well, and stay consistent — in person or online."
          className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
        />
        <p className="mt-1 text-xs text-subtle">Shown to your clients. A sentence or two is plenty.</p>
      </div>

      <div className="border-t border-border pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Label htmlFor="waiverText">{agreementTitle}</Label>
          {/* Keyed off the TEXT, not the version: the version is monotonic, so a trainer who
              clears their waiver would otherwise still see "v3 · 0 of 1 agreed" against an
              empty box. */}
          {waiverText?.trim() && (
            <span className="text-xs tabular-nums text-subtle">
              v{waiverVersion} · {acceptedCount} of {clientCount} agreed
            </span>
          )}
        </div>
        <textarea
          id="waiverText"
          name="waiverText"
          rows={12}
          maxLength={20000}
          value={waiver}
          onChange={(e) => setWaiver(e.target.value)}
          placeholder="Leave blank and clients won't be asked to agree to anything."
          className="w-full rounded-lg border border-border bg-elevated px-3 py-2 font-mono text-sm leading-relaxed text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
        />
        {waiver.trim() === '' && (
          <button
            type="button"
            onClick={() => setWaiver(waiverDraft)}
            className="mt-2 cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-border-strong hover:text-fg"
          >
            Start from a draft
          </button>
        )}
        <p className="mt-2 text-xs text-subtle">
          Every client agrees to this once before they can use the app.{' '}
          <strong className="font-medium text-muted">Editing it re-asks everyone</strong> — that
          is deliberate, so amended terms are actually agreed to. The draft is a starting point,
          not legal advice; have it reviewed before you rely on it.
        </p>
        <p className="mt-1 text-xs text-subtle">
          The draft fills in your own cancellation window and session expiry from Policies
          below, so the agreement and the app say the same thing.
        </p>
      </div>

      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <SubmitButton>Save</SubmitButton>
    </form>
  )
}
