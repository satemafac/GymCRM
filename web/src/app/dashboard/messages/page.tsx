import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronRightIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getInbox, getThread } from '@/lib/message-data'
import { getManagedClients } from '@/lib/scheduling-data'
import { getRosterOptions } from '@/lib/roster-data'
import { NewMessage } from '@/components/messages/new-message'
import { Thread } from '@/components/messages/thread'
import { cn, formatDateTime } from '@/lib/utils'

/**
 * Messages. Two different screens behind one tab, because the two roles need different
 * things from it.
 *
 * A CLIENT has one conversation — with the studio — so the tab is that conversation, open
 * and ready to type into. A guardian also answers for their dependents, so they get a short
 * list instead.
 *
 * STAFF have one conversation per client, so the tab is an inbox: anything waiting on an
 * answer first, then most recent, and "New message" to start one with anyone on the roster
 * (O10). It has its own place in the trainer's nav now — the desktop sidebar, and the header's
 * message icon on a phone, whose bottom bar is full (lib/nav.ts).
 */
export default async function MessagesPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.profileId) redirect('/dashboard')
  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const tenantName = ctx.active.tenants?.name ?? 'Your trainer'

  if (ctx.isCoach) {
    const [inbox, roster] = await Promise.all([
      getInbox(supabase, tenantId),
      getRosterOptions(supabase, tenantId),
    ])
    return (
      <>
        <h1 className="text-2xl font-semibold text-fg">Messages</h1>
        <p className="mt-1 text-sm text-muted">Conversations with your clients.</p>
        <div className="mt-4">
          <NewMessage clients={roster} />
        </div>
        <div className="mt-6 space-y-2">
          {inbox.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
              No messages yet. Start one with New message, or wait for a client to write — it
              lands here, and you get a notification.
            </p>
          ) : (
            inbox.map((t) => (
              <Link
                key={t.clientId}
                href={`/dashboard/messages/${t.clientId}`}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border bg-elevated px-4 py-3 transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={cn('truncate text-sm', t.unread ? 'font-semibold text-fg' : 'font-medium text-fg')}>
                      {t.clientName}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-subtle">
                      {formatDateTime(t.lastAt)}
                    </span>
                  </div>
                  <p className={cn('mt-0.5 truncate text-sm', t.unread ? 'text-fg' : 'text-muted')}>
                    {t.lastFromStaff ? 'You: ' : ''}
                    {t.lastBody}
                  </p>
                </div>
                {/* Colour is never the only signal (MASTER.md) — the count is a word too. */}
                {t.unread > 0 && (
                  <span className="shrink-0 rounded-full bg-brand px-2 py-0.5 text-xs font-medium tabular-nums text-brand-foreground">
                    {t.unread} new
                  </span>
                )}
                <ChevronRightIcon className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
              </Link>
            ))
          )}
        </div>
      </>
    )
  }

  // A client. A guardian with dependents chooses whose conversation; everyone else goes
  // straight into their own.
  const people = await getManagedClients(supabase, tenantId, ctx.profileId)
  if (people.length > 1) {
    return (
      <>
        <h1 className="text-2xl font-semibold text-fg">Messages</h1>
        <p className="mt-1 text-sm text-muted">Talk to {tenantName} about yourself or your family.</p>
        <div className="mt-6 space-y-2">
          {people.map((p) => (
            <Link
              key={p.id}
              href={p.isSelf ? '/dashboard/messages/me' : `/dashboard/messages/${p.id}`}
              className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3 text-sm text-fg transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              {p.isSelf ? 'My messages' : `About ${p.name}`}
              <ChevronRightIcon className="h-4 w-4 text-subtle" aria-hidden />
            </Link>
          ))}
        </div>
      </>
    )
  }

  const initial = await getThread(supabase, tenantId, ctx.profileId)
  return (
    <>
      <h1 className="text-2xl font-semibold text-fg">{tenantName}</h1>
      <p className="mt-1 text-sm text-muted">Messages with your trainer.</p>
      <div className="mt-6">
        <Thread
          tenantId={tenantId}
          clientId={ctx.profileId}
          initial={initial}
          viewerIsStaff={false}
          otherName={tenantName}
        />
      </div>
    </>
  )
}
