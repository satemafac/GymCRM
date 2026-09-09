import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BoltIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import {
  getAssignments,
  getExercises,
  getTemplateItemsByTemplate,
  getTemplates,
} from '@/lib/coaching-data'
import { getClients, getLocations } from '@/lib/scheduling-data'
import { tenantToday } from '@/lib/check-in-data'
import { addDays, getConsistency, getMuscleBalance } from '@/lib/training-load'
import { ConsistencyCard } from '@/components/training/consistency'
import { MuscleBalance } from '@/components/training/muscle-balance'
import { TemplateList } from '@/components/workouts/template-list'
import { AssignForm } from '@/components/workouts/assign-form'
import { hasProgrammingAccess } from '@/lib/client-type'
import { AssignmentList } from '@/components/workouts/assignment-list'
import { getPendingFormVideos } from '@/lib/form-video-data'
import { FormVideoReview } from '@/components/workouts/form-video-review'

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
    const today = await tenantToday(supabase, tenantId)
    const [assignments, balance, consistency] = await Promise.all([
      getAssignments(supabase, tenantId, { clientId: ctx.profileId }),
      getMuscleBalance(supabase, {
        tenantId,
        clientId: ctx.profileId,
        since: addDays(today, -29),
      }),
      getConsistency(supabase, { tenantId, clientId: ctx.profileId, today }),
    ])
    // Gated, and with nothing bought either — send them home rather than to an empty page
    // they have no tab for. Checked AFTER the query on purpose: an in-person client who
    // bought a program off the storefront still has assignments (RLS lets those through on
    // program_id), and locking them out of what they paid for would be the wrong gate.
    if (!ctx.hasProgramming && assignments.length === 0) redirect('/dashboard')

    return (
      <>
        <h1 className="text-2xl font-medium text-fg">Workouts</h1>
        <div className="mt-6">
          <AssignmentList assignments={assignments} showClient={false} />
        </div>
        {consistency.daysTrained > 0 && (
          <div className="mt-8 space-y-4">
            <ConsistencyCard consistency={consistency} />
            <MuscleBalance
              load={balance.load}
              totalSets={balance.totalSets}
              windowLabel="Last 30 days"
            />
          </div>
        )}
      </>
    )
  }

  const [templates, exercises, clients, assignments, locations, formVideos] = await Promise.all([
    getTemplates(supabase, tenantId),
    getExercises(supabase, tenantId),
    getClients(supabase, tenantId),
    getAssignments(supabase, tenantId, { limit: 20 }),
    getLocations(supabase, tenantId),
    getPendingFormVideos(supabase, tenantId),
  ])

  // Items for every template up front, in one query: expanding a workout is then instant
  // rather than a round trip, and the page cost stays flat as the trainer adds templates.
  const itemsByTemplate = await getTemplateItemsByTemplate(
    supabase,
    templates.map((t) => t.id),
  )

  // "Today" means today where the trainer coaches, not where the server runs.
  const today = todayIn(locations.find((l) => l.is_active)?.timezone || 'America/New_York')

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-medium text-fg">Workouts</h1>
        {/* The library lost its tab to this screen, so its way in lives here — beside the
            thing it feeds. */}
        {/* min-h-11 and the negative inset give this a real 44px target without adding
            visible padding — it was a 20px-tall tap strip, which is a miss waiting to
            happen next to a scrolling list. */}
        <Link
          href="/dashboard/library"
          className="-mr-2 inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-sm text-accent transition-opacity hover:opacity-80 active:opacity-60"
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

      {/* Above the library, because it is the only thing on this screen with someone waiting
          on the other end. No new nav tab: six is the hard ceiling on a 375px phone.

          Rendered even when EMPTY, which it did not used to be. The whole feature was
          invisible until the first video arrived, so Terrence — who had never seen one —
          asked on the 2026-09-07 call whether form checks went to his email, and the honest
          answer was that nobody had looked. A section that only exists once it has contents
          cannot answer "where does this show up on my end?" before it matters. */}
      <section className="mt-6">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
          Form checks
          {formVideos.length > 0 && (
            <span className="ml-2 rounded-full bg-brand/15 px-2 py-0.5 text-xs tabular-nums text-brand">
              {formVideos.length}
            </span>
          )}
        </h2>
        {formVideos.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-subtle">
            When a client films a set and sends it, it lands here and you get a notification.
            Watch it, write back, and they hear from you — all in the app.
          </p>
        ) : (
          <div className="space-y-3">
            {formVideos.map((v) => (
              <FormVideoReview key={v.id} video={v} canReview />
            ))}
          </div>
        )}
      </section>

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
                canProgram: hasProgrammingAccess(c.clientType),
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
