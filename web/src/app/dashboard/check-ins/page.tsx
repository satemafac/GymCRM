import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import {
  getCheckIns,
  getForms,
  getProgress,
  getQuestionsByForm,
  getSchedules,
  signPhotos,
  summariseCompliance,
  tenantToday,
  type CheckInRow,
} from '@/lib/check-in-data'
import { getClients } from '@/lib/scheduling-data'
import { FormBuilder } from '@/components/check-ins/form-builder'
import { ScheduleManager } from '@/components/check-ins/schedule-manager'
import { CheckInList, formatDay } from '@/components/check-ins/check-in-list'
import { ProgressView } from '@/components/check-ins/progress-view'
import { ClearMissed } from '@/components/check-ins/clear-missed'

export default async function CheckInsPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id

  // Top up any dates the nightly cron hasn't reached and flag overdue ones.
  //
  // Coach-only, and deliberately so. This is a WRITE on a read path — it takes row locks
  // and costs a round trip — and the cron already materialises 14 days ahead, so a client
  // opening their list will always find today's row waiting. Running it for them bought
  // nothing and put a write in front of the screen they open most.
  if (ctx.isCoach) {
    await supabase.rpc('materialize_check_ins', { _tenant: tenantId })
  }

  // Materialisation runs two weeks ahead so the cron can miss a night without leaving
  // holes. That horizon must not leak into the UI: a check-in dated a fortnight out is not
  // something anyone can act on today.
  const today = await tenantToday(supabase, tenantId)
  // A missed one the trainer cleared (O23) is no longer anyone's to do.
  const actionable = (c: CheckInRow) =>
    (c.status === 'missed' && !c.dismissedAt) || (c.status === 'pending' && c.dueOn <= today)

  if (!ctx.isCoach) {
    const [checkIns, progress] = await Promise.all([
      getCheckIns(supabase, tenantId, { clientId: ctx.profileId }),
      getProgress(supabase, tenantId, ctx.profileId),
    ])
    const progressPhotoUrls = Object.fromEntries(
      await signPhotos(supabase, progress.photos.map((p) => p.path)),
    )
    // Oldest first: the one you're most behind on is the one to do next. (Everything else
    // on this screen reads newest-first, which is right for history and wrong for a queue.)
    const open = checkIns.filter(actionable).sort((a, b) => a.dueOn.localeCompare(b.dueOn))
    const past = checkIns.filter((c) => c.status === 'submitted' || c.status === 'reviewed')
    const next = checkIns
      .filter((c) => c.status === 'pending' && c.dueOn > today)
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn))[0]

    return (
      <>
        <h1 className="text-2xl font-medium text-fg">Check-ins</h1>

        <section className="mt-6">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">To do</h2>
          <CheckInList
            checkIns={open}
            showClient={false}
            emptyMessage="Nothing due right now. Your trainer will schedule your check-ins here."
          />
          {/* One line, not a list — knowing the next one is coming is reassurance, not a
              task, and rendering fourteen future rows as "to do" made it look like a
              backlog the client was already failing. */}
          {next && (
            <p className="mt-3 text-sm text-muted">Next due {formatDay(next.dueOn)}.</p>
          )}
        </section>

        {(progress.metrics.length > 0 || progress.photos.length > 0) && (
          <section className="mt-8">
            <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
              Your progress
            </h2>
            <ProgressView progress={progress} photoUrls={progressPhotoUrls} />
          </section>
        )}

        {past.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">History</h2>
            <CheckInList checkIns={past} showClient={false} emptyMessage="" />
          </section>
        )}
      </>
    )
  }

  const [forms, schedules, checkIns, clients] = await Promise.all([
    getForms(supabase, tenantId),
    getSchedules(supabase, tenantId),
    getCheckIns(supabase, tenantId),
    getClients(supabase, tenantId),
  ])

  const questionsByForm = await getQuestionsByForm(
    supabase,
    forms.map((f) => f.id),
  )

  const needsReply = checkIns.filter((c) => c.status === 'submitted')
  // Overdue counts only the misses he has not cleared; cleared ones stay in Recent, as cleared.
  const compliance = summariseCompliance(checkIns.filter((c) => !(c.status === 'missed' && c.dismissedAt))).filter(
    (r) => r.missed > 0,
  )

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Check-ins</h1>

      {needsReply.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
            Waiting on your reply
          </h2>
          <CheckInList checkIns={needsReply} showClient emptyMessage="" />
        </section>
      )}

      {compliance.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">Overdue</h2>
          <ul className="space-y-2">
            {compliance.map((r) => (
              <li
                key={r.clientId}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
              >
                <span className="min-w-0 truncate text-sm text-fg">
                  {r.clientName ?? 'Client'}
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="text-xs tabular-nums text-danger">
                    {r.missed} missed{' '}
                    <span className="ml-1 text-muted">{r.submitted} done</span>
                  </span>
                  <ClearMissed clientId={r.clientId} clientName={r.clientName ?? 'Client'} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">Your forms</h2>
        <FormBuilder forms={forms} questionsByForm={questionsByForm} />
      </section>

      {/* Only once a form exists — a "Schedules" heading with nothing under it is worse
          than no heading, and there is nothing to schedule yet. */}
      {forms.some((f) => f.isActive) && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">Schedules</h2>
          <ScheduleManager
            forms={forms.filter((f) => f.isActive)}
            clients={clients.map((c) => ({ id: c.client_id, name: c.name || c.email || 'Client' }))}
            schedules={schedules}
          />
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
          Recent check-ins
        </h2>
        {/* Everything up to today. The scheduled-but-not-yet-due rows exist so nothing is
            lost if the cron misses a night — they are plumbing, and listing them here
            buried the real activity under a fortnight of placeholders. */}
        <CheckInList
          checkIns={checkIns.filter((c) => c.dueOn <= today)}
          showClient
          emptyMessage="No check-ins yet. Build a form and put it on a schedule."
        />
      </section>
    </>
  )
}
