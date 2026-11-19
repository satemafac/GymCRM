import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import {
  getAssignment,
  getEstimatedMaxes,
  getExercises,
  getLastSessions,
  getLoggedSets,
  getTemplateItems,
} from '@/lib/coaching-data'
import { TemplateBuilder } from '@/components/workouts/template-builder'
import { getSessionMinutes } from '@/lib/training-load'
import { WorkoutLogger } from '@/components/workouts/workout-logger'
import { FinishWorkout } from '@/components/workouts/finish-workout'
import { getFormVideosForAssignment } from '@/lib/form-video-data'
import { FormVideoOwn, FormVideoReview } from '@/components/workouts/form-video-review'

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

  // A row's intensity is a percentage of the client's max; this turns it into a load
  // ("75% of max ≈ 165 lb"). Asked only for the rows that carry one.
  const pctExercises = [...new Set(items.filter((i) => i.intensityPct != null).map((i) => i.exerciseId))]
  const maxes = await getEstimatedMaxes(supabase, {
    tenantId: assignment.tenantId,
    clientId: assignment.clientId,
    exerciseIds: pctExercises,
    excludeAssignmentId: id,
  })

  // The trainer reviews; the person who owns the workout logs it.
  const canLog = !ctx.isCoach
  const done = assignment.status === 'completed'

  // A workout from a program is this client's own copy (20261012000001), so the trainer can
  // adjust it for them alone — before they start it. A workout that points at a shared library
  // workout is not offered: editing that would change it for everyone it was given to.
  const canAdjust =
    ctx.isCoach && assignment.templateScope === 'client' && assignment.status === 'assigned' && !!assignment.templateId
  const exercises = canAdjust ? await getExercises(supabase, assignment.tenantId) : []

  // How long the session actually took, from the first logged set to the last. Tells the
  // trainer who is rushing and who is resting half an hour between sets — neither of which
  // the set numbers alone reveal.
  const minutes = await getSessionMinutes(supabase, id)

  // Form checks hanging off this workout. RLS scopes them: the client sees their own, staff
  // see their tenant's. Pending (unconfirmed) uploads are filtered out by the loader.
  const videos = await getFormVideosForAssignment(supabase, id)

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
          maxes={maxes}
          readOnly={!canLog || done}
          canSendFormVideo={canLog}
          clientId={assignment.clientId}
        />
      </div>

      {canLog && !done && items.length > 0 && (
        <div className="mt-6">
          <FinishWorkout assignmentId={assignment.id} />
        </div>
      )}

      {/* Form checks sit BELOW the sheet rather than inline with each exercise: watching and
          replying is a separate pass from reading the prescription, and threading a video
          player into the middle of a set list makes the sheet unusable on a phone. */}
      {videos.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-muted">
            Form checks
          </h2>
          <div className="space-y-3">
            {videos.map((v) =>
              ctx.isCoach ? (
                <FormVideoReview key={v.id} video={v} canReview />
              ) : (
                <FormVideoOwn key={v.id} video={v} />
              ),
            )}
          </div>
        </section>
      )}

      {canAdjust && assignment.templateId && (
        <section className="mt-8 space-y-3">
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted">
            {`Adjust for ${assignment.clientName ?? 'this client'}`}
          </h2>
          <p className="text-sm text-muted">
            Only this workout in their calendar changes — the program and your library stay as they
            are. Once they start it, it is theirs to log.
          </p>
          <TemplateBuilder templateId={assignment.templateId} items={items} exercises={exercises} />
        </section>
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
