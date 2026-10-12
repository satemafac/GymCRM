// The trainer's to-do list (O12) — reading it, and the one rule worth testing on its own: how
// a list of tasks is grouped for the screen.
import type { createClient } from '@/lib/supabase/server'

type Db = Awaited<ReturnType<typeof createClient>>

export type TaskRow = {
  id: string
  title: string
  /** YYYY-MM-DD, or null for "whenever". */
  dueOn: string | null
  clientId: string | null
  clientName: string | null
  doneAt: string | null
}

/** Done tasks stay visible this long, so a mis-tap can be undone and a finished day reads as one. */
export const DONE_SHOWN_DAYS = 7

/** Every open task, plus anything finished in the last week. Staff only — RLS says so. */
export async function getTasks(db: Db, tenantId: string): Promise<TaskRow[]> {
  const doneSince = new Date(Date.now() - DONE_SHOWN_DAYS * 864e5).toISOString()
  const { data } = await db
    .from('tasks')
    .select('id, title, due_on, client_id, done_at')
    .eq('tenant_id', tenantId)
    // Quoted: a timestamp is full of the dots and colons PostgREST's filter syntax splits on.
    .or(`done_at.is.null,done_at.gte."${doneSince}"`)
    .order('due_on', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })
    .limit(500)
  const rows = (data ?? []) as {
    id: string
    title: string
    due_on: string | null
    client_id: string | null
    done_at: string | null
  }[]

  const clientIds = [...new Set(rows.map((r) => r.client_id).filter(Boolean))] as string[]
  const names = new Map<string, string>()
  if (clientIds.length) {
    const { data: profiles } = await db.from('profiles').select('id, full_name, email').in('id', clientIds)
    for (const p of (profiles ?? []) as { id: string; full_name: string | null; email: string | null }[]) {
      names.set(p.id, p.full_name?.trim() || p.email || 'Client')
    }
  }

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    dueOn: r.due_on,
    clientId: r.client_id,
    clientName: r.client_id ? (names.get(r.client_id) ?? null) : null,
    doneAt: r.done_at,
  }))
}

/** Open tasks due today or earlier, in the studio's own timezone — the nav badge. */
export async function dueTaskCount(db: Db, tenantId: string): Promise<number> {
  const { data } = await db.rpc('due_task_count', { _tenant: tenantId })
  return typeof data === 'number' ? data : 0
}

export type TaskGroupKey = 'overdue' | 'today' | 'upcoming' | 'someday' | 'done'

export const TASK_GROUP_LABELS: Record<TaskGroupKey, string> = {
  overdue: 'Overdue',
  today: 'Today',
  upcoming: 'Upcoming',
  someday: 'No date',
  done: 'Done',
}

/**
 * The list as the screen shows it: what is late first, then today, then what is coming, then
 * the undated ones, then what is finished. Dated groups run soonest first; undated tasks keep
 * the order they were written in; done ones show the most recently finished first. Empty
 * groups are dropped. `today` is the studio's date (YYYY-MM-DD), passed in so this stays pure.
 */
export function groupTasks(
  tasks: TaskRow[],
  today: string,
): { key: TaskGroupKey; label: string; tasks: TaskRow[] }[] {
  const by: Record<TaskGroupKey, TaskRow[]> = { overdue: [], today: [], upcoming: [], someday: [], done: [] }
  for (const t of tasks) {
    if (t.doneAt) by.done.push(t)
    else if (!t.dueOn) by.someday.push(t)
    else if (t.dueOn < today) by.overdue.push(t)
    else if (t.dueOn === today) by.today.push(t)
    else by.upcoming.push(t)
  }
  const soonest = (a: TaskRow, b: TaskRow) => (a.dueOn ?? '').localeCompare(b.dueOn ?? '')
  by.overdue.sort(soonest)
  by.upcoming.sort(soonest)
  by.done.sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''))

  return (Object.keys(TASK_GROUP_LABELS) as TaskGroupKey[])
    .map((key) => ({ key, label: TASK_GROUP_LABELS[key], tasks: by[key] }))
    .filter((g) => g.tasks.length > 0)
}
