import type { createClient } from '@/lib/supabase/server'

type Db = Awaited<ReturnType<typeof createClient>>

export type MessageRow = {
  id: string
  clientId: string
  authorId: string
  body: string
  fromStaff: boolean
  readAt: string | null
  createdAt: string
}

export type ThreadSummary = {
  clientId: string
  clientName: string
  lastBody: string
  lastAt: string
  lastFromStaff: boolean
  /** Messages from the client that no staff member has read yet. */
  unread: number
}

const toRow = (m: Record<string, unknown>): MessageRow => ({
  id: m.id as string,
  clientId: m.client_id as string,
  authorId: m.author_id as string,
  body: m.body as string,
  fromStaff: m.from_staff as boolean,
  readAt: (m.read_at as string | null) ?? null,
  createdAt: m.created_at as string,
})

/**
 * One client's conversation, oldest first.
 *
 * Capped at the most recent 200: a year of weekly check-ins and replies is well under that,
 * and an unbounded read is how a long-running client's thread becomes the slowest page in
 * the app. Fetched newest-first and reversed, so the cap drops the OLDEST messages rather
 * than the newest.
 */
export async function getThread(db: Db, tenantId: string, clientId: string): Promise<MessageRow[]> {
  const { data } = await db
    .from('messages')
    .select('id, client_id, author_id, body, from_staff, read_at, created_at')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(200)
  return (data ?? []).map(toRow).reverse()
}

/**
 * The trainer's inbox: one row per client who has a conversation, unread first, then newest.
 *
 * Built from the most recent 500 messages across the tenant rather than a GROUP BY, because
 * RLS applies per row and PostgREST cannot aggregate for us. 500 covers every active
 * conversation for a studio this size many times over; a thread with no message in the
 * newest 500 is dormant, and it is still reachable from the client's own page.
 */
export async function getInbox(db: Db, tenantId: string): Promise<ThreadSummary[]> {
  const { data } = await db
    .from('messages')
    .select('client_id, body, from_staff, read_at, created_at')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(500)
  const rows = data ?? []
  if (rows.length === 0) return []

  const byClient = new Map<string, ThreadSummary>()
  for (const r of rows) {
    const id = r.client_id as string
    let t = byClient.get(id)
    if (!t) {
      // Newest-first, so the first row seen for a client is their latest message.
      t = {
        clientId: id,
        clientName: '',
        lastBody: r.body as string,
        lastAt: r.created_at as string,
        lastFromStaff: r.from_staff as boolean,
        unread: 0,
      }
      byClient.set(id, t)
    }
    if (!r.from_staff && !r.read_at) t.unread++
  }

  const ids = [...byClient.keys()]
  const { data: people } = await db.from('profiles').select('id, full_name, email').in('id', ids)
  for (const p of people ?? []) {
    const t = byClient.get(p.id as string)
    if (t) t.clientName = (p.full_name as string) || (p.email as string) || 'Client'
  }

  return sortThreads([...byClient.values()])
}

/**
 * Inbox order: anything waiting on the trainer first, then most recently active.
 *
 * Waiting-ness is a yes/no, not a count — a thread with 3 unread is not more urgent than one
 * with 1. The first version compared counts directly, so two unread threads with DIFFERENT
 * counts tied at zero and were never ordered by recency. Pure so `verify:messages` can test
 * it without a database.
 */
export function sortThreads(threads: ThreadSummary[]): ThreadSummary[] {
  return [...threads].sort((a, b) => {
    const aw = a.unread > 0 ? 1 : 0
    const bw = b.unread > 0 ? 1 : 0
    if (aw !== bw) return bw - aw
    return b.lastAt.localeCompare(a.lastAt)
  })
}

/** Messages from clients that no staff member has read. What the trainer's badge counts. */
export async function staffUnreadCount(db: Db, tenantId: string): Promise<number> {
  const { count } = await db
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('from_staff', false)
    .is('read_at', null)
  return count ?? 0
}

/**
 * Messages from staff the client has not read — across their own thread and any dependent's
 * they manage, because a guardian answers for both. RLS already limits the rows to threads
 * this person may read, which is exactly the set they are responsible for.
 */
export async function clientUnreadCount(db: Db, tenantId: string): Promise<number> {
  const { count } = await db
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('from_staff', true)
    .is('read_at', null)
  return count ?? 0
}
