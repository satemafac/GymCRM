import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BoltIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import {
  getAssignments,
  getExercises,
  getTemplateItems,
  getTemplates,
  type TemplateItemRow,
} from '@/lib/coaching-data'
import { getClients, getLocations } from '@/lib/scheduling-data'
import { TemplateList } from '@/components/workouts/template-list'
import { AssignForm } from '@/components/workouts/assign-form'
import { AssignmentList } from '@/components/workouts/assignment-list'

// Today's calendar date in a given zone, as YYYY-MM-DD. Computed on the server so the
// date input's default cannot disagree between render and hydration.
function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export default async function WorkoutsPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id

  if (!ctx.isCoach) {
    const assignments = await getAssignments(supabase, tenantId, { clientId: ctx.profileId })
    return (
      <>
        <h1 className="text-2xl font-medium text-fg">Workouts</h1>
        <div className="mt-6">
          <AssignmentList assignments={assignments} showClient={false} />
        </div>
      </>
    )
  }

  const [templates, exercises, clients, assignments, locations] = await Promise.all([
    getTemplates(supabase, tenantId),
    getExercises(supabase, tenantId),
    getClients(supabase, tenantId),
    getAssignments(supabase, tenantId, { limit: 20 }),
    getLocations(supabase, tenantId),
  ])

  // Items for every template up front: a trainer has a handful of workouts, so this makes
  // expanding one instant instead of a round trip.
  const itemLists = await Promise.all(templates.map((t) => getTemplateItems(supabase, t.id)))
  const itemsByTemplate: Record<string, TemplateItemRow[]> = {}
  templates.forEach((t, i) => {
    itemsByTemplate[t.id] = itemLists[i]
  })

  // "Today" means today where the trainer coaches, not where the server runs.
  const today = todayIn(locations.find((l) => l.is_active)?.timezone || 'America/New_York')

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-medium text-fg">Workouts</h1>
        {/* The library lost its tab to this screen, so its way in lives here — beside the
            thing it feeds. */}
        <Link
          href="/dashboard/library"
          className="shrink-0 text-sm text-accent transition-opacity hover:opacity-80"
        >
          Exercise library
          {exercises.length > 0 && (
            <span className="ml-1 tabular-nums text-muted">({exercises.length})</span>
          )}
        </Link>
      </div>

      {exercises.length === 0 && (
        <p className="mt-4 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted">
          Your exercise library is empty — seed it first, then build workouts from it.
        </p>
      )}

      <section className="mt-6">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
          Your workouts
        </h2>
        <TemplateList
          templates={templates}
          exercises={exercises}
          itemsByTemplate={itemsByTemplate}
        />
      </section>

      {templates.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
            Assign to a client
          </h2>
          {clients.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
              No clients on the roster yet.
            </p>
          ) : (
            <AssignForm
              templates={templates}
              clients={clients.map((c) => ({
                id: c.client_id,
                name: c.name || c.email || 'Client',
              }))}
              today={today}
            />
          )}
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-medium uppercase tracking-wide text-muted">
          <BoltIcon className="h-4 w-4" aria-hidden />
          Recently assigned
        </h2>
        <AssignmentList assignments={assignments} showClient />
      </section>
    </>
  )
}
