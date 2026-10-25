'use client'

import { useActionState, useState } from 'react'
import { PaperAirplaneIcon } from '@heroicons/react/24/outline'
import { sendCampaign, type ActionState } from '@/app/actions/campaigns'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { Input, Label, SubmitButton, Select, selectClass } from '@/components/ui/form'
import type { TagRow } from '@/lib/tag-data'

// Write once, send to a group. The gap this closes, in the trainer's words: "no way to email
// all Maryland clients at once."
//
// Sending is irreversible and goes to real people, so the audience is stated in plain numbers
// BEFORE the button, and the button itself names the count. "Send to 12 clients" is a very
// different prompt from "Send".

export function EmailComposer({ tags, totalClients }: { tags: TagRow[]; totalClients: number }) {
  const [state, action] = useActionState<ActionState, FormData>(sendCampaign, undefined)
  useActionRefresh(state)
  const [tagId, setTagId] = useState('')

  const selected = tags.find((t) => t.id === tagId)
  const audience = selected ? selected.clientCount : totalClients
  const audienceLabel = selected ? selected.name : 'everyone on your roster'

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <header className="mb-3">
        <h2 className="text-lg font-medium text-fg">Email a group</h2>
        <p className="mt-1 text-sm text-muted">
          One message to a whole group at once. Everyone gets their own copy — nobody sees who
          else it went to.
        </p>
      </header>

      <form action={action} className="space-y-3">
        <div>
          <Label htmlFor="campaign-tag">Send to</Label>
          <Select
            id="campaign-tag"
            name="tagId"
            value={tagId}
            onChange={(e) => setTagId(e.target.value)}
            className={selectClass}
          >
            <option value="">Everyone on my roster ({totalClients})</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name} ({tag.clientCount})
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label htmlFor="campaign-subject">Subject</Label>
          <Input
            id="campaign-subject"
            name="subject"
            placeholder="Studio closed this Monday"
            maxLength={150}
            required
          />
        </div>

        <div>
          <Label htmlFor="campaign-body">Message</Label>
          <textarea
            id="campaign-body"
            name="body"
            rows={6}
            maxLength={5000}
            required
            placeholder={'Hi!\n\nQuick heads up — the Frederick studio opens an hour later on Monday.'}
            className="min-h-11 w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
          />
          {/* Say what will actually be added, so the unsubscribe line is never a surprise
              that makes a trainer think their message was altered. */}
          <p className="mt-1 text-xs text-subtle">
            An unsubscribe link is added automatically — group email has to have one.
          </p>
        </div>

        {/* The audience, in numbers, immediately above the irreversible button. */}
        <p className="text-sm text-muted">
          Sending to{' '}
          <strong className="tabular-nums text-fg">
            {audience} client{audience === 1 ? '' : 's'}
          </strong>{' '}
          in {audienceLabel}.
          {audience === 0 && ' Add someone to this group first.'}
        </p>

        <div className="flex items-center gap-3">
          <SubmitButton>
            <PaperAirplaneIcon className="mr-2 inline h-4 w-4" aria-hidden />
            Send to {audience} client{audience === 1 ? '' : 's'}
          </SubmitButton>
        </div>
      </form>

      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="mt-2 text-sm text-brand">{state.ok}</p>}
    </section>
  )
}
