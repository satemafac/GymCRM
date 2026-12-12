import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon, ChatBubbleLeftRightIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getCheckIns, getProgress, signPhotos, tenantToday } from '@/lib/check-in-data'
import { addDays, getConsistency, getMuscleBalance } from '@/lib/training-load'
import { ConsistencyCard } from '@/components/training/consistency'
import { MuscleBalance } from '@/components/training/muscle-balance'
import { getProfile, signAvatar } from '@/lib/profile-data'
import { ProgressView } from '@/components/check-ins/progress-view'
import { Avatar } from '@/components/profile/avatar'
import { IntakeCard } from '@/components/profile/intake-card'
import { CheckInList } from '@/components/check-ins/check-in-list'
import { WorkoutCalendar } from '@/components/workouts/workout-calendar'
import { ProgramBanner } from '@/components/workouts/program-banner'
import { getClientCalendar, getClientPrograms } from '@/lib/client-calendar-data'
import { getCreditHistory } from '@/lib/credit-history'
import { CreditHistory } from '@/components/booking/credit-history'
import { getBookingSeries, getClientBalance, getLocations, getUpcomingConfirmed } from '@/lib/scheduling-data'
import { WeeklySeriesList } from '@/components/booking/weekly-series'
import { TrainerSessionList } from '@/components/booking/session-list'
import { BookClientForm } from '@/components/booking/book-client-form'
import { getFoodLog, getNutritionGoal, getNutritionWeek, lastLoggedOn } from '@/lib/nutrition-data'
import { suggestTargets, sumEntries } from '@/lib/nutrition'
import { hasNutritionAccess, hasProgrammingAccess } from '@/lib/client-type'
import { getClientMaxes } from '@/lib/client-maxes'
import { getExercises } from '@/lib/coaching-data'
import { ClientMaxes } from '@/components/training/client-maxes'
import { daysBetween } from '@/lib/program-calendar'
import { GoalForm } from '@/components/nutrition/goal-form'
import { DaySummary } from '@/components/nutrition/day-summary'
import { FoodList } from '@/components/nutrition/food-list'
import { WeekStrip } from '@/components/nutrition/week-strip'

// The sessions a client page lists before "N more after these": a weekly series is a year of
// rows at most, and its card already says where it ends.
const SESSIONS_SHOWN = 6

// One client, over time — the trainer's answer to "how is she actually doing?".
//
// The roster shows a snapshot (credits, location); this shows the trend, which is what a
// coaching conversation is built on.
export default async function ClientProgressPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')
  // Staff-only. A client reaching this URL for someone else gets nothing back from RLS
  // anyway, but failing here is clearer than rendering an empty shell.
  if (!ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id

  const profile = await getProfile(supabase, id)
  if (!profile) notFound()

  const today = await tenantToday(supabase, tenantId)
  const [
    progress,
    checkIns,
    calendar,
    programs,
    avatarUrl,
    balance,
    consistency,
    creditHistory,
    series,
    sessions,
    credits,
    locations,
    goal,
    foodToday,
    foodWeek,
    lastFood,
  ] = await Promise.all([
    getProgress(supabase, tenantId, id),
    getCheckIns(supabase, tenantId, { clientId: id, limit: 12 }),
    getClientCalendar(supabase, tenantId, id, today),
    getClientPrograms(supabase, tenantId, id),
    signAvatar(supabase, profile.avatarPath),
    getMuscleBalance(supabase, { tenantId, clientId: id, since: addDays(today, -29) }),
    getConsistency(supabase, { tenantId, clientId: id, today }),
    getCreditHistory(supabase, tenantId, id),
    getBookingSeries(supabase, tenantId, id),
    getUpcomingConfirmed(supabase, tenantId, { clientId: id }),
    getClientBalance(supabase, tenantId, id),
    getLocations(supabase, tenantId),
    getNutritionGoal(supabase, tenantId, id),
    getFoodLog(supabase, tenantId, id, today),
    getNutritionWeek(supabase, tenantId, id, today),
    lastLoggedOn(supabase, tenantId, id),
  ])
  // Their maxes (20261206000001), for clients who get programs in the app: an in-person client's
  // programming lives on his spreadsheet. The library is read only when the card is shown.
  const programmed = hasProgrammingAccess(profile.clientType)
  const [maxes, library] = programmed
    ? await Promise.all([getClientMaxes(supabase, tenantId, id), getExercises(supabase, tenantId)])
    : [[], []]
  const photoUrls = Object.fromEntries(
    await signPhotos(
      supabase,
      progress.photos.map((p) => p.path),
    ),
  )

  const name = profile.fullName || profile.email || 'Client'

  return (
    <>
      <Link
        href="/dashboard/clients"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden />
        Clients
      </Link>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar url={avatarUrl} name={name} size="md" />
          <h1 className="truncate text-2xl font-medium text-fg">{name}</h1>
        </div>
        {/* Where a trainer already is when he thinks "I should tell her that". Starting a
            conversation should not require finding an inbox first. */}
        <Link
          href={`/dashboard/messages/${id}`}
          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-4 text-sm text-fg transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 active:scale-[0.98]"
        >
          <ChatBubbleLeftRightIcon className="h-4 w-4 text-brand" aria-hidden />
          Message
        </Link>
      </div>

      <section className="mt-6">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">Intake</h2>
        <IntakeCard profile={profile} />

        {/* Directly under the intake: when a balance is queried, this is the answer, and the
            trainer is already on this screen looking at who the client is. */}
        <div className="mt-4">
          <CreditHistory
            entries={creditHistory}
            summary="Credit history"
            emptyLabel="No credits bought, used or adjusted yet."
          />
        </div>
      </section>

      {/* Their sessions, all in one place: Today only shows the next two weeks of everyone's,
          and a weekly series (O5) is managed as one thing here. Booking starts on this client. */}
      <section className="mt-8">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">Sessions</h2>
        <div className="space-y-3">
          <WeeklySeriesList series={series} />
          {sessions.length === 0 ? (
            <p className="text-sm text-muted">Nothing booked.</p>
          ) : (
            <>
              <TrainerSessionList rows={sessions.slice(0, SESSIONS_SHOWN)} showClient={false} />
              {sessions.length > SESSIONS_SHOWN && (
                <p className="text-xs text-subtle">
                  {`${sessions.length - SESSIONS_SHOWN} more after these.`}
                </p>
              )}
            </>
          )}
          <BookClientForm
            clients={[{ id, name, balance: credits.balance }]}
            locations={locations.filter((l) => l.is_active).map((l) => ({ id: l.id, name: l.name }))}
            defaultClientId={id}
            summary={`+ Book ${name.split(' ')[0]} in`}
          />
        </div>
      </section>

      {/* id: Today's "Programs ending" (O26) and its notice link here, where the next block goes on. */}
      <section id="training" className="mt-8 scroll-mt-20">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted">Training</h2>
          {/* Their progress over the last few months, to read or send (O31). */}
          <Link
            href={`/dashboard/clients/${id}/report`}
            className="inline-flex min-h-11 items-center text-sm text-accent transition-opacity hover:opacity-80"
          >
            Progress report →
          </Link>
        </div>
        <div className="space-y-4">
          <ConsistencyCard consistency={consistency} />
          <MuscleBalance
            load={balance.load}
            totalSets={balance.totalSets}
            windowLabel="Last 30 days"
            emptyMessage={`${name} hasn't logged any sets in the last 30 days.`}
          />
          {programmed && (
            <ClientMaxes
              clientId={id}
              maxes={maxes}
              exercises={library.map((e) => ({ id: e.id, name: e.name, category: e.category, isActive: e.isActive }))}
              today={today}
            />
          )}
        </div>
      </section>

      {/* Nutrition (O7): his targets for them, and what they have logged against them. The
          trainer's Nutrition tab (O18) links each client straight here. */}
      <section id="nutrition" className="mt-8 scroll-mt-20">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">Nutrition</h2>
        {hasNutritionAccess(profile.clientType) ? (
          <div className="space-y-4">
            <GoalForm clientId={id} current={goal} suggestion={suggestTargets(profile, today)} />
            <p className="text-xs text-subtle">{loggedText(lastFood, today)}</p>
            <DaySummary target={goal} eaten={sumEntries(foodToday)} noTargetText="No targets set yet. Today so far:" />
            <FoodList entries={foodToday} editable={false} />
            <WeekStrip week={foodWeek} target={goal} />
          </div>
        ) : (
          <p className="text-sm text-muted">
            In-person clients don&rsquo;t track nutrition. Online and hybrid clients do.
          </p>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">Progress</h2>
        <ProgressView progress={progress} photoUrls={photoUrls} />
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
          Recent check-ins
        </h2>
        <CheckInList checkIns={checkIns} showClient={false} emptyMessage="No check-ins yet." />
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
          Workouts
        </h2>
        {/* The same calendar the client sees, so "what's coming up for her" is one glance — a
            date-sorted list of eight would have shown the last weeks of any program. */}
        <div className="space-y-6">
          <ProgramBanner programs={programs} today={today} linkToProgram />
          <WorkoutCalendar items={calendar} today={today} emptyMessage="Nothing assigned yet." />
        </div>
      </section>
    </>
  )
}

/** "Last logged today / yesterday / 4 days ago" — how a trainer spots who has stopped. */
function loggedText(last: string | null, today: string): string {
  if (!last) return 'They have not logged any food yet.'
  const days = daysBetween(last, today)
  if (days <= 0) return 'Last logged today.'
  if (days === 1) return 'Last logged yesterday.'
  return `Last logged ${days} days ago.`
}
