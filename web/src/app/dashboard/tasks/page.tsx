import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { tenantToday } from '@/lib/check-in-data'
import { getRosterOptions } from '@/lib/roster-data'
import { getTasks, groupTasks } from '@/lib/task-data'
import { TaskComposer, TaskItem } from '@/components/tasks/task-list'

/**
 * Tasks — the trainer's to-do list (O12).
 *
 * Modelled on the one Terrence saw in HubFit (competitor-ux-notes §8a, #38–39): a line of text
 * and an optional due date, late ones in red, a count on the nav. Ours can also name a client,
 * since his follow-ups are about clients. Staff only, in the database as well as here — a
 * to-do that names a client is exactly what that client must never read.
 */
export default async function TasksPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const [tasks, roster, today] = await Promise.all([
    getTasks(supabase, tenantId),
    getRosterOptions(supabase, tenantId),
    tenantToday(supabase, tenantId),
  ])
  const groups = groupTasks(tasks, today)

  return (
    <>
      <h1 className="text-2xl font-semibold text-fg">Tasks</h1>
      <p className="mt-1 text-sm text-muted">
        Your to-do list. Only you and your staff see it — never a client, even one it mentions.
      </p>

      <div className="mt-4">
        <TaskComposer clients={roster} />
      </div>

      {groups.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
          Nothing to do. Add a follow-up — a programme to send, a client to chase — and give it a
          date to have it counted on Today.
        </p>
      ) : (
        <div className="mt-6 space-y-6">
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`tasks-${g.key}`}>
              <h2
                id={`tasks-${g.key}`}
                className={
                  g.key === 'overdue'
                    ? 'mb-2 text-sm font-medium uppercase tracking-wide text-danger'
                    : 'mb-2 text-sm font-medium uppercase tracking-wide text-muted'
                }
              >
                {g.label}
                <span className="ml-2 tabular-nums">{g.tasks.length}</span>
              </h2>
              <ul className="space-y-2">
                {g.tasks.map((t) => (
                  <TaskItem
                    key={t.id}
                    task={t}
                    clients={roster}
                    today={today}
                    overdue={g.key === 'overdue'}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
