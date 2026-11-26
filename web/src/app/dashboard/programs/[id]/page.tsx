import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { tenantToday } from '@/lib/check-in-data'
import { getExercises, getTemplateItemsByTemplate, getTemplates } from '@/lib/coaching-data'
import { getCalendarProgram } from '@/lib/program-calendar-data'
import { getRosterOptions } from '@/lib/roster-data'
import { nextMonday } from '@/lib/program-calendar'
import { ProgramHeader } from '@/components/programs/calendar/program-header'
import { ProgramSchedule } from '@/components/programs/calendar/program-schedule'
import { AssignProgram, EnrolmentList } from '@/components/programs/calendar/program-clients'
import { ProgramSaleSection } from '@/components/programs/calendar/program-sale'
import { ProgressionPanel } from '@/components/programs/calendar/progression-panel'
import { getOrigin } from '@/lib/origin'

/**
 * One program: its weeks and days, and the clients on it (O4, O6).
 *
 * Build week 1 from the library, repeat it into the weeks after, adjust any day — each day is the
 * program's own copy, so the library never changes underneath it. Then start a client on a date:
 * every day becomes a dated workout in their calendar, their own copy again (20261012000001).
 */
export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) redirect('/dashboard')
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const program = await getCalendarProgram(supabase, tenantId, id)
  if (!program) notFound()

  const [library, exercises, itemsByTemplate, roster, today, origin] = await Promise.all([
    getTemplates(supabase, tenantId),
    getExercises(supabase, tenantId),
    // Every day's exercises up front, in one query: opening a day is then instant.
    getTemplateItemsByTemplate(
      supabase,
      program.workouts.map((w) => w.templateId),
    ),
    getRosterOptions(supabase, tenantId),
    tenantToday(supabase, tenantId),
    getOrigin(),
  ])

  return (
    <>
      <Link
        href="/dashboard/programs"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden />
        Programs
      </Link>

      <ProgramHeader
        id={program.id}
        title={program.title}
        summary={program.summary}
        weeks={program.weeks}
        workoutCount={program.workouts.length}
      />

      <section aria-labelledby="schedule" className="space-y-3">
        <h2 id="schedule" className="text-sm font-medium uppercase tracking-wide text-muted">
          Schedule
        </h2>
        <p className="text-sm text-muted">
          Day 1 is each client&rsquo;s start date, whatever weekday that is. Build a week, then
          repeat it.
        </p>
        <ProgramSchedule
          programId={program.id}
          weeks={program.weeks}
          workouts={program.workouts}
          library={library}
          exercises={exercises}
          itemsByTemplate={itemsByTemplate}
        />
      </section>

      {/* O9: write week 1, pick a model, and every week after fills itself in. */}
      <section aria-labelledby="progression" className="space-y-3">
        <h2 id="progression" className="text-sm font-medium uppercase tracking-wide text-muted">
          Progression
        </h2>
        <ProgressionPanel
          programId={program.id}
          weeks={program.weeks}
          trainingDays={[...new Set(program.workouts.filter((w) => w.week === 1).map((w) => w.day))].sort((x, y) => x - y)}
          week1Count={program.workouts.filter((w) => w.week === 1).length}
          laterCount={program.workouts.filter((w) => w.week > 1).length}
        />
      </section>

      <section aria-labelledby="clients" className="space-y-3">
        <h2 id="clients" className="text-sm font-medium uppercase tracking-wide text-muted">
          Clients on this program
        </h2>
        <AssignProgram
          programId={program.id}
          clients={roster}
          defaultStart={nextMonday(today)}
          hasWorkouts={program.workouts.length > 0}
        />
        <EnrolmentList programId={program.id} enrolments={program.enrolments} today={today} />
      </section>

      {/* O8: the same program, sold from a link. Under the workouts area, where he asked for it,
          rather than on the Business page. */}
      <section aria-labelledby="sell" className="space-y-3">
        <h2 id="sell" className="text-sm font-medium uppercase tracking-wide text-muted">
          Sell this program
        </h2>
        <ProgramSaleSection
          programId={program.id}
          title={program.title}
          sale={program.sale}
          hasWorkouts={program.workouts.length > 0}
          origin={origin}
          tenantSlug={ctx.active.tenants?.slug ?? ''}
        />
      </section>
    </>
  )
}
