'use client'

import { useActionState, useState } from 'react'
import { removeOwnChannel, setOwnChannel } from '@/app/actions/video-channel'
import type { ActionState } from '@/app/actions/scheduling'
import { RowAction } from '@/components/scheduling/row-action'
import { Input, Label, MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'

export type OwnChannel = { handle: string; label: string; clips: number; error: string | null }

/**
 * The studio's own YouTube channel (O17 step 2): paste its link and its clips are suggested first,
 * for every exercise without a video. Read at once, then every six hours with the others. Only
 * public clips are found: YouTube does not list a channel's unlisted or private ones to an app.
 */
export function OwnChannelCard({ channel }: { channel: OwnChannel | null }) {
  const [state, action] = useActionState<ActionState, FormData>(setOwnChannel, undefined)
  useActionRefresh(state)
  // In state: a refused save must not wipe the link he pasted (React resets the form either way).
  const [value, setValue] = useState('')

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="font-medium text-fg">Your channel</h2>
      {channel ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            <span className="text-fg">{channel.label}</span>
            {` (${channel.handle}) · ${channel.clips.toLocaleString()} ${channel.clips === 1 ? 'clip' : 'clips'} read. Its clips are suggested first.`}
            {channel.error ? ' The last read failed; it is tried again every six hours.' : ''}
          </p>
          <RowAction
            action={removeOwnChannel}
            id="own"
            label="Remove"
            confirm={{
              title: `Stop suggesting ${channel.handle}?`,
              message: 'Its clips that are waiting go too. Videos you have already added stay on their exercises.',
              confirmLabel: 'Remove',
            }}
          />
        </div>
      ) : (
        <form action={action} onReset={(e) => e.preventDefault()} className="mt-2 space-y-2">
          <p className="text-sm text-muted">
            Paste your YouTube channel’s link and your own clips are suggested first, for every exercise without a video.
            Title each clip with the exercise’s name as it is in your library.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <Label htmlFor="own-channel">Channel link or @handle</Label>
              <Input
                id="own-channel"
                name="channel"
                required
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="https://youtube.com/@yourchannel"
                autoComplete="off"
              />
            </div>
            <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Add channel</MiniSubmit>
          </div>
          {state?.error && (
            <p role="alert" className="text-sm text-danger">
              {state.error}
            </p>
          )}
        </form>
      )}
      {state?.ok && <p className="mt-2 text-sm text-brand">{state.ok}</p>}
    </section>
  )
}
