'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { PaperAirplaneIcon } from '@heroicons/react/24/solid'
import { sendMessage, markThreadRead, type ActionState } from '@/app/actions/messages'
import { createClient } from '@/lib/supabase/client'
import type { MessageRow } from '@/lib/message-data'
import { cn, formatDateTime } from '@/lib/utils'

/** How often an OPEN thread checks for new messages. */
const POLL_MS = 6000

/**
 * One conversation, from either side.
 *
 * "Mine" is decided by which SIDE a message came from, not by who wrote it. On the trainer's
 * screen every staff message sits on the right, including a colleague's — the thread is
 * between the client and the studio, and a client reads it the same way.
 *
 * No Realtime (see 20260926000001). While the thread is open it polls for rows newer than the
 * last one it has, through the browser client, so the same SELECT policy applies as on the
 * server. It pauses when the tab is hidden: a phone in a pocket should not keep asking.
 */
export function Thread({
  tenantId,
  clientId,
  initial,
  viewerIsStaff,
  otherName,
}: {
  tenantId: string
  clientId: string
  initial: MessageRow[]
  viewerIsStaff: boolean
  /** Who you are talking to — the client's name for staff, the business for a client. */
  otherName: string
}) {
  const [messages, setMessages] = useState<MessageRow[]>(initial)
  const [draft, setDraft] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const lastAt = useRef<string | null>(initial.at(-1)?.createdAt ?? null)
  /** The poll's fetch, exposed so a send can pull its own message in immediately. */
  const fetchNew = useRef<(() => Promise<void>) | null>(null)

  // Clearing the box and fetching the new row happen HERE, in the action path, not in an
  // effect watching the result — setState in an effect body is the render-purity rule this
  // codebase holds to, and the first cut broke it.
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const result = await sendMessage(prev, fd)
    if (result?.ok) {
      setDraft('')
      await fetchNew.current?.()
    }
    return result
  }, undefined)

  // Opening the thread is what "read" means here — not scrolling past a bubble.
  useEffect(() => {
    void markThreadRead(clientId)
  }, [clientId])

  // Fetch anything newer than what we have. TWO callers, and they differ on purpose:
  //
  //   the POLL only runs while the tab is visible — a phone in a pocket should not keep
  //   asking the server for a conversation nobody is looking at;
  //
  //   a SEND fetches unconditionally. The first cut routed both through the same
  //   visibility gate, so in a pane that reported `hidden` the trainer's own message was
  //   written, the box cleared, and the bubble never appeared. Someone who just tapped Send
  //   is by definition looking; there is no case where their own message should not show.
  useEffect(() => {
    const supabase = createClient()
    let stopped = false

    async function fetchSince() {
      if (stopped) return
      let q = supabase
        .from('messages')
        .select('id, client_id, author_id, body, from_staff, read_at, created_at')
        .eq('tenant_id', tenantId)
        .eq('client_id', clientId)
        .order('created_at', { ascending: true })
      if (lastAt.current) q = q.gt('created_at', lastAt.current)
      const { data } = await q
      if (stopped || !data || data.length === 0) return

      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id))
        const fresh = data
          .filter((m) => !seen.has(m.id as string))
          .map((m) => ({
            id: m.id as string,
            clientId: m.client_id as string,
            authorId: m.author_id as string,
            body: m.body as string,
            fromStaff: m.from_staff as boolean,
            readAt: (m.read_at as string | null) ?? null,
            createdAt: m.created_at as string,
          }))
        return fresh.length ? [...prev, ...fresh] : prev
      })
      lastAt.current = data.at(-1)!.created_at as string
      // Anything that arrived while the thread was open has, by definition, been seen.
      if (data.some((m) => (m.from_staff as boolean) !== viewerIsStaff)) void markThreadRead(clientId)
    }

    const poll = () => {
      if (document.visibilityState === 'visible') void fetchSince()
    }

    fetchNew.current = fetchSince
    const id = window.setInterval(poll, POLL_MS)
    const onVisible = () => poll()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      fetchNew.current = null
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [tenantId, clientId, viewerIsStaff])

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  return (
    <div className="flex flex-col">
      <div className="space-y-2 pb-4" aria-live="polite">
        {messages.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
            {viewerIsStaff
              ? `No messages with ${otherName} yet. Anything you send lands in their app.`
              : `Message ${otherName} here instead of texting — about a session, a check-in, or anything else.`}
          </p>
        ) : (
          messages.map((m) => {
            const mine = m.fromStaff === viewerIsStaff
            return (
              <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-4 py-2.5',
                    mine
                      ? 'rounded-br-md bg-brand text-brand-foreground'
                      : 'rounded-bl-md border border-border bg-elevated text-fg',
                  )}
                >
                  <p className="whitespace-pre-wrap break-words text-base leading-snug">{m.body}</p>
                  <p
                    className={cn(
                      'mt-1 text-[11px] tabular-nums',
                      mine ? 'text-brand-foreground/70' : 'text-subtle',
                    )}
                  >
                    {/* Pinned to the studio zone, as every time in this app is — otherwise the
                        server renders UTC and the browser local, and React throws #418. */}
                    {formatDateTime(m.createdAt)}
                    {mine && m.readAt ? ' · Read' : ''}
                  </p>
                </div>
              </div>
            )
          })
        )}
        <div ref={bottom} />
      </div>

      <form action={action} className="sticky bottom-24 flex items-end gap-2 rounded-2xl border border-border bg-card p-2 lg:bottom-4">
        <input type="hidden" name="clientId" value={clientId} />
        <label htmlFor="msg-body" className="sr-only">
          Message
        </label>
        {/* text-base, not text-sm: below 16px iOS zooms the whole page when the box is
            focused, which on a chat screen means every single message. MASTER.md. */}
        <textarea
          id="msg-body"
          name="body"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={1}
          maxLength={4000}
          placeholder="Write a message…"
          className="max-h-40 min-h-11 flex-1 resize-none rounded-lg bg-transparent px-3 py-2.5 text-base text-fg placeholder:text-subtle outline-none"
        />
        <button
          type="submit"
          disabled={pending || draft.trim() === ''}
          aria-label="Send message"
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-brand text-brand-foreground transition-[transform,opacity] duration-150 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
        >
          <PaperAirplaneIcon className="h-5 w-5" aria-hidden />
        </button>
      </form>
      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
    </div>
  )
}
