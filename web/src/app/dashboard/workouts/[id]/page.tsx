import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import {
  getAssignment,
  getLastSessions,
  getLoggedSets,
  getTemplateItems,
} from '@/lib/coaching-data'
import { getSessionMinutes } from '@/lib/training-load'
import { WorkoutLogger } from '@/components/workouts/workout-logger'
import { FinishWorkout } from '@/components/workouts/finish-workout'

export default async function AssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  // RLS is the gate: a client who isn't on this assignment gets no row back at all.
  const assignment = await getAssignment(supabase, id)
  if (!assignment) notFound()

  const [items, logged] = await Promise.all([
    assignment.templateId
      ? getTemplateItems(supabase, assignment.templateId)
      : Promise.resolve([]),
    getLoggedSets(supabase, id),
  ])

  // What this client last did for each movement on the sheet. Excludes the current
  // assignment so "last" never means "the set you just logged ten seconds ago".
  const lastSessions = await getLastSessions(supabase, {
    tenantId: assignment.tenantId,
    clientId: assignment.clientId,
    exerciseIds: [...new Set(items.map((i) => i.exerciseId))],
    excludeAssignmentId: id,
  })

  // The trainer reviews; the person who owns the workout logs it.
  const canLog = !ctx.isCoach
  const done = assignment.status === 'completed'

  // How long the session actually took, from the first logged set to the last. Tells the
  // trainer who is rushing and who is resting half an hour between sets — neither of which
  // the set numbers alone reveal.
  const minutes = await getSessionMinutes(supabase, id)

  return (
    <>
      <Link
        href="/dashboard/workouts"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden />
        Workouts
      </Link>

      <h1 className="mt-2 text-2xl font-medium text-fg">{assignment.title}</h1>
      <p className="mt-1 text-sm text-muted">
        {ctx.isCoach && assignment.clientName ? `${assignment.clientName} · ` : ''}
        {done ? 'Completed' : assignment.status === 'in_progress' ? 'In progress' : 'Not started'}
        {minutes != null && <span className="tabular-nums"> · {minutes} min</span>}
      </p>

      {assignment.trainerNote && (
        <p className="mt-4 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted">
          {assignment.trainerNote}
        </p>
      )}

      <div className="mt-6">
        <WorkoutLogger
          assignmentId={assignment.id}
          items={items}
          logged={logged}
          lastSessions={lastSessions}
          readOnly={!canLog || done}
          clientId={assignment.clientId}
        />
      </div>

      {canLog && !done && items.length > 0 && (
        <div className="mt-6">
          <FinishWorkout assignmentId={assignment.id} />
        </div>
      )}

      {done && assignment.clientNote && (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-muted">
            {ctx.isCoach ? 'Client note' : 'Your note'}
          </h2>
          <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-fg">
            {assignment.clientNote}
          </p>
        </section>
      )}
    </>
  )
}
