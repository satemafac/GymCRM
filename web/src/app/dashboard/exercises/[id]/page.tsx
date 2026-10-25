import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getExerciseDetail, getExerciseSessions } from '@/lib/exercise-stats'
import { isTenantClient, tenantToday } from '@/lib/check-in-data'
import { getManagedClients } from '@/lib/scheduling-data'
import { getProfile } from '@/lib/profile-data'
import { getExerciseCategories } from '@/lib/coaching-data'
import { ExerciseDetail } from '@/components/exercises/exercise-detail'

// One exercise: what it works, and how you've done on it over time.
//
// Built after the 2026-08-10 demo, where the trainer pointed at Hevy: an exercise should
// open to a muscle diagram rather than a video, with your history behind it. The diagram is
// drawn from `primary_muscles`/`secondary_muscles`; every chart here is computed from
// logged_sets we were already collecting.
export default async function ExercisePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{
    client?: string
    from?: string
    q?: string
    cat?: string
    archived?: string
  }>
}) {
  const { id } = await params
  const sp = await searchParams
  const { client: requestedClient, from } = sp

  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id

  // RLS scopes the read to the caller's tenant, so a guessed id from another gym is a 404
  // rather than a leak.
  const exercise = await getExerciseDetail(supabase, id)
  if (!exercise || exercise.tenantId !== tenantId) notFound()

  // Whose history to chart. Never trust the query string: a coach's target must be a member
  // of this tenant, and a client may only ever look at themselves or a dependent they manage.
  let historyClientId: string | null = null
  let whose: string | null = null

  if (ctx.isCoach) {
    if (requestedClient && (await isTenantClient(supabase, tenantId, requestedClient))) {
      historyClientId = requestedClient
      const profile = await getProfile(supabase, requestedClient)
      whose = profile?.fullName || profile?.email || 'Client'
    }
  } else {
    const managed = await getManagedClients(supabase, tenantId, ctx.profileId)
    const match = requestedClient && managed.find((m) => m.id === requestedClient)
    historyClientId = match ? match.id : ctx.profileId
    whose = match && !match.isSelf ? match.name : null
  }

  const [sessions, today, categories] = await Promise.all([
    historyClientId
      ? getExerciseSessions(supabase, { tenantId, clientId: historyClientId, exerciseId: id })
      : Promise.resolve([]),
    tenantToday(supabase, tenantId),
    // Only staff can edit an exercise (exercises_manage), so only staff need the picker's list.
    ctx.isCoach ? getExerciseCategories(supabase, tenantId) : Promise.resolve([]),
  ])

  // Back to the library the way you left it, not to an unfiltered list of 128. The filter
  // rides along on the link in; here it is rebuilt from KNOWN KEYS rather than by trusting a
  // `back` URL off the query string, which would be an open redirect wearing a helpful hat.
  const libraryBack = () => {
    const params = new URLSearchParams()
    if (typeof sp.q === 'string' && sp.q) params.set('q', sp.q)
    if (typeof sp.cat === 'string' && sp.cat) params.set('cat', sp.cat)
    if (sp.archived === '1') params.set('archived', '1')
    const qs = params.toString()
    return qs ? `/dashboard/library?${qs}` : '/dashboard/library'
  }
  const backHref = from === 'library' ? libraryBack() : '/dashboard/workouts'
  const backLabel = from === 'library' ? 'Exercise library' : 'Workouts'

  return (
    <>
      <Link
        href={backHref}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden />
        {backLabel}
      </Link>

      <div className="mt-2">
        <ExerciseDetail
          exerciseId={exercise.id}
          name={exercise.name}
          category={exercise.category}
          notes={exercise.notes}
          videoUrl={exercise.videoUrl}
          primaryMuscles={exercise.primaryMuscles}
          secondaryMuscles={exercise.secondaryMuscles}
          sessions={sessions}
          today={today}
          whose={whose}
          canEdit={ctx.isCoach}
          categories={categories}
        />
      </div>
    </>
  )
}
