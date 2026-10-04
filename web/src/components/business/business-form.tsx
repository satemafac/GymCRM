'use client'

import { useActionState, useState } from 'react'
import { updateBusiness, type ActionState } from '@/app/actions/tenant'
import { Input, Label, FieldError, SubmitButton } from '@/components/ui/form'
import { agreementQuotes, renderAgreement } from '@/lib/waiver-template'
import type { TenantPolicies } from '@/lib/policies'

export function BusinessForm({
  name,
  bio,
  waiverText,
  waiverDraft,
  policies,
  agreementTitle,
  waiverVersion,
  acceptedCount,
  clientCount,
}: {
  name: string
  bio: string | null
  waiverText: string | null
  /** Offered when no agreement exists yet, so the trainer edits a draft rather than a blank
   *  box. Carries its placeholders: they are filled in when a client reads it, not here. */
  waiverDraft: string
  /** The numbers in force, for the preview. The same ones /waiver fills in. */
  policies: TenantPolicies
  /** "<Business> Client Membership Agreement" — derived from the tenant, never hardcoded. */
  agreementTitle: string
  waiverVersion: number
  acceptedCount: number
  clientCount: number
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateBusiness, undefined)
  const [waiver, setWaiver] = useState(waiverText ?? '')
  // Keyed off the SAVED text: the hint is about what saving the name would do today.
  const quotesName = agreementQuotes(waiverText).business

  return (
    <form action={action} className="space-y-5">
      <div>
        <Label htmlFor="name">Business name</Label>
        <Input id="name" name="name" defaultValue={name} required maxLength={120} />
        {quotesName && (
          <p className="mt-1 text-xs text-subtle">
            Your agreement uses this name, so changing it asks every client to agree again.
          </p>
        )}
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
        {/* The braces are written as string expressions because JSX would otherwise read them
            as code. Every wrap point after an expression carries an explicit {' '}: this
            repo has lost a space that way five times (CLAUDE.md). */}
        <p className="mt-1 text-xs text-subtle">
          Words in double braces fill themselves in for each client:{' '}
          <code className="font-mono text-muted">{'{{cancelWindow}}'}</code>{' '}
          and{' '}
          <code className="font-mono text-muted">{'{{validity}}'}</code>{' '}
          from Policies below, and{' '}
          <code className="font-mono text-muted">{'{{business}}'}</code>{' '}
          from your business name. So the agreement always says what the app does, and changing
          one of those asks every client to agree again.
        </p>
        {waiver.trim() !== '' && (
          <details className="mt-3 rounded-lg border border-border bg-elevated">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm text-muted transition-colors hover:text-fg">
              See it as your clients do
            </summary>
            <div className="max-h-80 overflow-y-auto border-t border-border px-3 py-3 text-sm leading-relaxed whitespace-pre-wrap text-fg">
              {renderAgreement(waiver, { businessName: name, ...policies })}
            </div>
          </details>
        )}
      </div>

      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <SubmitButton>Save</SubmitButton>
    </form>
  )
}
