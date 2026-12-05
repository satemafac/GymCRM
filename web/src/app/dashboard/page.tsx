import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getSessionContext } from '@/lib/auth-context'
import { getRenewalRadar } from '@/lib/renewal-data'
import { RenewalRadar } from '@/components/booking/renewal-radar'
import { getPurchasedPrograms } from '@/lib/program-data'
import { tenantToday } from '@/lib/check-in-data'
import { MyPrograms } from '@/components/programs/my-programs'
import { finalizeSignup } from '@/lib/finalize-signup'
import { isLateCancel, readPolicies } from '@/lib/policies'
import { createClient } from '@/lib/supabase/server'
import { daysUntil, formatDay } from '@/lib/utils'
import {
  getClientBalance,
  getClientBookings,
  getBookableSlots,
  getAssignedLocationId,
  getPackages,
  getPendingRequests,
  getUpcomingConfirmed,
  countConfirmedFrom,
  getManagedClients,
  getSubscriptions,
  getClients,
  getLocations,
} from '@/lib/scheduling-data'
import { isStripeConfigured } from '@/lib/stripe'
import { signOut } from '@/app/actions/auth'
import { approveBooking, cancelBooking } from '@/app/actions/booking'
import { CreateWorkspaceForm } from '@/components/create-workspace-form'
import { RequestSessionForm } from '@/components/booking/request-session-form'
import { SlotPicker } from '@/components/booking/slot-picker'
import { BuyPackages } from '@/components/booking/buy-packages'
import { BookingHistory } from '@/components/booking/booking-history'
import { BookClientForm } from '@/components/booking/book-client-form'
import { SessionWhen, TrainerSessionList } from '@/components/booking/session-list'
import { studioDateOf, studioWallClockOf } from '@/lib/studio-time'
import { formatProgramDate } from '@/lib/program-calendar'
import { getPendingFormVideos } from '@/lib/form-video-data'
import { staffUnreadCount } from '@/lib/message-data'
import { dueTaskCount } from '@/lib/task-data'
import { getNutritionRoster } from '@/lib/nutrition-data'
import { getProgramsEnding } from '@/lib/client-calendar-data'
import { ProgramsEnding } from '@/components/programs/programs-ending'
import { getClientReports, getReportsDue } from '@/lib/progress-report-data'
import { dateText, periodLabel } from '@/lib/progress-report'
import { getOpenOffers } from '@/lib/package-offers'
import { LAPSED_DAYS, logStatus } from '@/lib/nutrition-roster'
import { hasNutritionAccess, hasSessions } from '@/lib/client-type'
import { shownToClient } from '@/lib/package-audience'
import { TransitionButton } from '@/components/booking/transition-button'
import { DeclineChoice } from '@/components/booking/decline-choice'
import { SubscriptionCard } from '@/components/booking/subscription-card'
import { AddDependentForm } from '@/components/family/add-dependent-form'
import { getCreditHistory } from '@/lib/credit-history'
import { CreditHistory } from '@/components/booking/credit-history'

const STATUS_TONE: Record<string, string> = {
  requested: 'bg-elevated text-muted',
  confirmed: 'bg-brand/15 text-brand',
  completed: 'bg-elevated text-subtle',
  cancelled: 'bg-elevated text-subtle',
  declined: 'bg-elevated text-subtle',
  no_show: 'bg-danger/15 text-danger',
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[status] ?? 'bg-elevated text-muted'}`}
    >
      {status.replace('_', ' ')}
    </span>
  )
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; client?: string }>
}) {
  const { checkout, client } = await searchParams
  let ctx = await getSessionContext()
  if (!ctx) redirect('/login')

  // Catch any pending signup intent the confirmation flow didn't finish.
  if (!ctx.active) {
    await finalizeSignup()
    ctx = (await getSessionContext()) ?? ctx
  }

  if (!ctx.active) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <div className="rounded-2xl border border-border bg-card p-8">
          <h1 className="text-2xl font-medium text-fg">Set up your workspace</h1>
          <p className="mb-6 mt-2 text-muted">
            Name your training business to get started. (Joining as a client? Open the invite link
            your trainer sent instead.)
          </p>
          <CreateWorkspaceForm />
          <div className="mt-8">
            <form action={signOut}>
              <button
                type="submit"
                className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </main>
    )
  }

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id

  return (
    <>
      {/* An online client has no sessions (O29): their page is "Today", like the tab that opens it. */}
      <h1 className="text-2xl font-medium text-fg">{ctx.isCoach || !hasSessions(ctx.clientType) ? 'Today' : 'My sessions'}</h1>

      {ctx.isCoach ? (
        <TrainerView supabase={supabase} tenantId={tenantId} />
      ) : (
        <ClientView
          supabase={supabase}
          tenantId={tenantId}
          userId={ctx.profileId}
          requestedClientId={client}
          checkout={checkout}
          cancellationWindowHours={readPolicies(ctx.active.tenants?.policies).cancellationWindowHours}
        />
      )}
    </>
  )
}

// --- Client -----------------------------------------------------------------

// What the client is told before cancelling. Inside the studio's cancellation window the credit
// does not come back (cancel_booking decides; isLateCancel is the same test), so a late session
// says so instead of promising it back.
function cancelConfirm(startsAt: string, nowIso: string, windowHours: number) {
  const nowMs = Date.parse(nowIso)
  if (!isLateCancel(startsAt, nowMs, windowHours)) {
    return {
      title: 'Cancel this session?',
      message: 'Your credit goes back to your balance and the time reopens.',
      confirmLabel: 'Cancel session',
    }
  }
  const when =
    Date.parse(startsAt) <= nowMs
      ? 'It has already started'
      : `It is less than ${windowHours} hour${windowHours === 1 ? '' : 's'} away`
  return {
    title: 'Cancel this session?',
    message: `${when}, so this is a late cancellation: the credit will not come back. The time still reopens.`,
    confirmLabel: 'Cancel anyway',
  }
}

async function ClientView({
  supabase,
  tenantId,
  userId,
  requestedClientId,
  checkout,
  cancellationWindowHours,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>
  tenantId: string
  userId: string
  requestedClientId?: string
  checkout?: string
  cancellationWindowHours: number
}) {
  // A guardian can act as themselves or any dependent they manage. Only ids in this
  // list are honoured, so a hand-typed ?client= can't reach someone else's schedule.
  const managed = await getManagedClients(supabase, tenantId, userId)
  const activeId =
    requestedClientId && managed.some((m) => m.id === requestedClientId) ? requestedClientId : userId
  const isSelf = activeId === userId
  const activeName = managed.find((m) => m.id === activeId)?.name ?? 'Me'
  // An online client has no sessions with the trainer (O29, his email of 2026-11-26), so no
  // balance, no ledger and no "you're out of credits" for whoever is being viewed.
  const activeType = managed.find((m) => m.id === activeId)?.clientType
  const showSessions = hasSessions(activeType)
  // Programmes bought outright. Scoped to whoever is being viewed, so a guardian sees the
  // dependent's library rather than their own when switched.
  const purchased = await getPurchasedPrograms(supabase, activeId)
  // Progress reports their trainer sent (O31), newest first.
  const reports = await getClientReports(supabase, tenantId, activeId, 3)
  // Only a calendar program needs today (its week and its next workout); skip the read otherwise.
  const purchaseToday = purchased.some((p) => p.calendar) ? await tenantToday(supabase, tenantId) : ''

  const assignedLocationId = await getAssignedLocationId(supabase, tenantId, activeId)
  const [
    { balance, expiresAt },
    { upcoming, past },
    { slots, configured },
    allPackages,
    subscriptions,
    creditHistory,
    offered,
  ] =
    await Promise.all([
      getClientBalance(supabase, tenantId, activeId),
      getClientBookings(supabase, activeId),
      getBookableSlots(supabase, tenantId, assignedLocationId),
      getPackages(supabase, tenantId),
      getSubscriptions(supabase, tenantId, [activeId]),
      getCreditHistory(supabase, tenantId, activeId),
      // Packages their trainer sent them (O22), hidden from the shop or not.
      getOpenOffers(supabase, tenantId, activeId),
    ])
  // The shop for whoever is being viewed: their type's packages only (his email of 2026-12-02).
  // A package their trainer sent them comes through `offered`, whatever it is for.
  const packages = allPackages.filter((p) => p.is_active && shownToClient(p, activeType))
  const paymentsEnabled = isStripeConfigured()
  // Credits held against not-yet-approved requests (restored if the trainer declines).
  const pendingCount = upcoming.filter((b) => b.status === 'requested').length
  // One reading, used four times below. Zero or negative means the deadline has passed and
  // tonight's sweep has not run yet.
  const expiryDays = expiresAt ? daysUntil(expiresAt) : 0
  // One clock reading for every Cancel dialog below. A late cancel keeps the credit, so its
  // dialog must not promise it back. The request form's earliest time comes from it too.
  const nowIso = new Date().toISOString()

  return (
    <>
      {checkout === 'success' && (
        <p className="rounded-lg border border-border bg-elevated px-4 py-3 text-sm text-brand">
          {showSessions ? 'Payment received — your credits will appear here shortly.' : 'Payment received — thank you.'}
        </p>
      )}
      {checkout === 'cancelled' && (
        <p className="rounded-lg border border-border bg-elevated px-4 py-3 text-sm text-muted">
          Checkout cancelled — no charge was made.
        </p>
      )}

      {/* Above the scheduling furniture: someone who just paid for a programme should see it
          first, not hunt for it under family switching and credit balances. */}
      <MyPrograms programs={purchased} today={purchaseToday} />

      {reports.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-medium text-fg">{isSelf ? 'Your progress reports' : `${activeName}'s progress reports`}</h2>
          <ul className="mt-3 space-y-2">
            {reports.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/dashboard/progress/${r.id}`}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-2 text-sm transition-[transform,border-color] duration-100 ease-out hover:border-border-strong active:scale-[0.99]"
                >
                  <span className="text-fg">{periodLabel(r.from, r.to)}</span>
                  <span className="shrink-0 text-xs text-accent">Open →</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-medium text-fg">Who is this for?</h2>
          <details className="group">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-sm text-muted transition-colors hover:text-fg">
              + Add family member
            </summary>
            <div className="mt-3">
              <AddDependentForm />
            </div>
          </details>
        </div>
        {managed.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {managed.map((m) => (
              <Link
                key={m.id}
                href={m.isSelf ? '/dashboard' : `/dashboard?client=${m.id}`}
                aria-current={m.id === activeId ? 'page' : undefined}
                className={`rounded-full px-4 py-1.5 text-sm transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.98] ${
                  m.id === activeId
                    ? 'border border-brand bg-brand/10 text-fg'
                    : 'border border-border bg-elevated text-muted hover:border-border-strong hover:text-fg'
                }`}
              >
                {m.name}
              </Link>
            ))}
          </div>
        )}
        <p className="mt-3 text-sm text-muted">
          {managed.length > 1
            ? `${showSessions ? 'Credits, schedule' : 'Schedule'} and payments below are ${isSelf ? 'yours' : `${activeName}'s`} — each family member is tracked separately.`
            : `Add a family member to give them their own schedule${showSessions ? ', credits' : ''} and payments.`}
        </p>
      </section>

      {showSessions && (
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-medium text-fg">
            {isSelf ? 'Sessions remaining' : `${activeName}'s sessions remaining`}
          </h2>
          <span className="text-3xl font-semibold tabular-nums text-brand">{balance}</span>
        </div>
        {pendingCount > 0 && (
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />
            <span>
              <span className="tabular-nums text-warning">{pendingCount}</span> held for pending
              approval — restored if your trainer declines.
            </span>
          </p>
        )}
        {balance <= 0 && pendingCount === 0 && (
          <p className="mt-2 text-sm text-muted">
            You&apos;re out of session credits. Buy a package below or ask your trainer.
          </p>
        )}
        {/* Only shown when there is actually something to lose. A deadline printed against a
            zero balance is noise, and the whole point of surfacing it is that nobody should
            discover their sessions expired after the fact.

            The past-deadline branch is not dead code: the sweep runs nightly, so there is a
            window of up to a day where the date has passed and the credits are still there.
            Without it this said "-1 days left". */}
        {balance > 0 && expiresAt && (
          <p
            className={`mt-2 text-sm ${expiryDays <= 14 ? 'text-warning' : 'text-muted'}`}
          >
            {expiryDays <= 0 ? (
              <>
                {balance === 1 ? 'This session' : 'These sessions'} expired on{' '}
                <span className="tabular-nums">{formatDay(expiresAt)}</span> — ask your trainer.
              </>
            ) : (
              <>
                Use {balance === 1 ? 'it' : 'them'} by{' '}
                <span className="tabular-nums">{formatDay(expiresAt)}</span> —{' '}
                <span className="tabular-nums">{expiryDays}</span>{' '}
                {expiryDays === 1 ? 'day' : 'days'} left.
              </>
            )}
          </p>
        )}
      </section>
      )}

      {/* Under the balance, not buried: the point is that a client can answer "where did my
          sessions go" themselves, rather than asking and being told from memory. */}
      {showSessions && (
        <CreditHistory
          entries={creditHistory}
          summary={isSelf ? 'Where my sessions went' : `Where ${activeName}'s sessions went`}
          emptyLabel="Nothing yet — this fills in as you buy and use sessions."
        />
      )}

      {subscriptions.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-medium text-fg">
            {isSelf ? 'Your plan' : `${activeName}'s plan`}
          </h2>
          <SubscriptionCard subscriptions={subscriptions} />
        </section>
      )}

      {(packages.length > 0 || offered.length > 0) && (
        // #buy: where a package their trainer sent them (O22) is waiting — the notice links here.
        <section id="buy" className="scroll-mt-20 rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-medium text-fg">
            {showSessions
              ? isSelf ? 'Buy sessions' : `Buy sessions for ${activeName}`
              : isSelf ? 'Buy coaching' : `Buy coaching for ${activeName}`}
          </h2>
          <BuyPackages
            packages={packages}
            offered={offered}
            paymentsEnabled={paymentsEnabled}
            clientId={isSelf ? undefined : activeId}
          />
        </section>
      )}

      {/* Only in-person and hybrid clients ask for sessions (his email of 2026-12-02);
          request_booking refuses an online one as well. */}
      {showSessions && (
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">
          {isSelf ? 'Request a session' : `Request a session for ${activeName}`}
        </h2>
        {balance <= 0 ? (
          <p className="mt-2 text-sm text-muted">Add credits to book a session.</p>
        ) : configured ? (
          slots.length > 0 ? (
            <div className="mt-4">
              <p className="mb-3 text-sm text-muted">Pick an open time:</p>
              <SlotPicker slots={slots} clientId={isSelf ? undefined : activeId} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">
              No open times in the next two weeks. Check back soon.
            </p>
          )
        ) : (
          <div className="mt-4">
            <RequestSessionForm clientId={isSelf ? undefined : activeId} min={studioWallClockOf(nowIso)} />
          </div>
        )}
      </section>
      )}

      {/* An online client sees a session only if their trainer booked one. */}
      {(showSessions || upcoming.length > 0) && (
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">Upcoming</h2>
        {upcoming.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No upcoming sessions yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {upcoming.map((b) => (
              <li
                key={b.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3"
              >
                <div className="flex flex-col gap-1">
                  <SessionWhen row={b} />
                  <StatusBadge status={b.status} />
                </div>
                <TransitionButton
                  action={cancelBooking}
                  bookingId={b.id}
                  label="Cancel"
                  tone="danger"
                  confirm={cancelConfirm(b.starts_at, nowIso, cancellationWindowHours)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      {past.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-medium text-fg">History</h2>
          <div className="mt-2">
            <BookingHistory bookings={past} />
          </div>
        </section>
      )}
    </>
  )
}

// --- Trainer ----------------------------------------------------------------

async function TrainerView({
  supabase,
  tenantId,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>
  tenantId: string
}) {
  // One clock reading, taken here and handed to the radar, so "reminded 2d ago" is computed
  // from the same instant the rows were selected against — and never from the browser's.
  const nowIso = new Date().toISOString()
  // Today is the next two weeks of the diary. With weekly sessions (O5) "every confirmed session
  // from now on" is a year of rows per client; the rest are on each client's page.
  const windowEndIso = new Date(Date.parse(nowIso) + 14 * 86_400_000).toISOString()
  // The studio's date, read once for everything on Today that counts days.
  const todayP = tenantToday(supabase, tenantId)
  const [pending, confirmed, laterCount, radar, clients, locations, formVideos, unreadMessages, dueTasks, nutrition, ending, reportsDue] =
    await Promise.all([
      getPendingRequests(supabase, tenantId),
      getUpcomingConfirmed(supabase, tenantId, { beforeIso: windowEndIso }),
      countConfirmedFrom(supabase, tenantId, windowEndIso),
      getRenewalRadar(supabase, tenantId, nowIso),
      getClients(supabase, tenantId),
      getLocations(supabase, tenantId),
      getPendingFormVideos(supabase, tenantId),
      staffUnreadCount(supabase, tenantId),
      dueTaskCount(supabase, tenantId),
      // Who has stopped logging food (O18). The triage screen must never fail on it, so a
      // failure only costs the card its count.
      todayP
        .then(async (today) => ({ today, logs: await getNutritionRoster(supabase, tenantId, today) }))
        .catch(() => null),
      // Whose block runs out this week (O26). Like nutrition, a failure costs only the card.
      todayP
        .then(async (today) => ({ today, rows: await getProgramsEnding(supabase, tenantId, today) }))
        .catch(() => null),
      // Online clients due a progress report (O31). A failure costs only the card.
      todayP.then((today) => getReportsDue(supabase, tenantId, today)).catch(() => []),
    ])
  const tracking = clients.filter((c) => hasNutritionAccess(c.clientType))
  const foodLapsed = nutrition
    ? tracking.filter((c) => logStatus(nutrition.logs.get(c.client_id)?.lastLoggedOn ?? null, nutrition.today).kind === 'lapsed')
        .length
    : 0

  return (
    <>
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">
          Requests
          {pending.length > 0 && <span className="ml-2 tabular-nums text-brand">{pending.length}</span>}
        </h2>
        {pending.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No pending requests.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {pending.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-fg">{b.clientName ?? 'Client'}</span>
                  <SessionWhen row={b} />
                  {b.client_note && <span className="text-xs text-muted">“{b.client_note}”</span>}
                </div>
                <div className="flex items-center gap-2">
                  <TransitionButton action={approveBooking} bookingId={b.id} label="Approve" tone="primary" />
                  <DeclineChoice bookingId={b.id} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* A client who filmed a set is waiting on an answer, exactly like a booking request —
          so it belongs on the triage screen, not only on Workouts where the queue lives. He
          starts his day here; a video sitting unwatched for three days because the only
          pointer to it was on another tab is the failure this prevents. Shown only when
          there is something to see: Today earns its authority by never crying wolf. */}
      {/* A client waiting on a reply is the same kind of thing as a booking request or a
          form check: someone on the other end. Messages has its own way in now (the desktop
          sidebar, the header icon on a phone — lib/nav.ts), and this card stays as the triage
          signal: loud when something is waiting, quiet otherwise, but always there, because an
          inbox you can only find when it is non-empty is the form-check problem again. */}
      <Link
        href="/dashboard/messages"
        className={
          unreadMessages > 0
            ? 'flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-card px-4 py-3 text-sm transition-colors hover:border-brand/60 sm:px-6'
            : 'flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm transition-colors hover:border-border-strong sm:px-6'
        }
      >
        <span className="text-fg">
          {unreadMessages > 0 ? (
            <>
              <span className="font-medium tabular-nums text-brand">{unreadMessages}</span>{' '}
              unread message{unreadMessages === 1 ? '' : 's'}
            </>
          ) : (
            'Messages'
          )}
        </span>
        <span className="shrink-0 text-xs text-accent">{unreadMessages > 0 ? 'Reply →' : 'Open →'}</span>
      </Link>

      {/* His to-do list (O12). On a phone this card is the way in — the bottom bar is full — so
          it is always here, quiet until something is due today or late. */}
      <Link
        href="/dashboard/tasks"
        className={
          dueTasks > 0
            ? 'flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-card px-4 py-3 text-sm transition-colors hover:border-brand/60 sm:px-6'
            : 'flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm transition-colors hover:border-border-strong sm:px-6'
        }
      >
        <span className="text-fg">
          {dueTasks > 0 ? (
            <>
              <span className="font-medium tabular-nums text-brand">{dueTasks}</span>{' '}
              {dueTasks === 1 ? 'task' : 'tasks'} due
            </>
          ) : (
            'Tasks'
          )}
        </span>
        <span className="shrink-0 text-xs text-accent">Open →</span>
      </Link>

      {/* The trainer's Nutrition tab (O18). Like Tasks, this card is the way in on a phone, so it
          is here whenever anyone tracks — loud only when someone has stopped logging, not for
          those who never started. */}
      {tracking.length > 0 && (
        <Link
          href="/dashboard/nutrition"
          className={
            foodLapsed > 0
              ? 'flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-card px-4 py-3 text-sm transition-colors hover:border-brand/60 sm:px-6'
              : 'flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm transition-colors hover:border-border-strong sm:px-6'
          }
        >
          <span className="text-fg">
            {foodLapsed > 0 ? (
              <>
                <span className="font-medium tabular-nums text-brand">{foodLapsed}</span>
                {` ${foodLapsed === 1 ? 'client hasn’t' : 'clients haven’t'} logged food in ${LAPSED_DAYS}+ days`}
              </>
            ) : (
              'Nutrition'
            )}
          </span>
          <span className="shrink-0 text-xs text-accent">Open →</span>
        </Link>
      )}

      {ending && (
        <ProgramsEnding
          rows={ending.rows}
          today={ending.today}
          names={new Map(clients.map((c) => [c.client_id, c.name || c.email || 'A client']))}
        />
      )}

      {reportsDue.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-medium text-fg">
            Progress reports due
            <span className="ml-2 tabular-nums text-brand">{reportsDue.length}</span>
          </h2>
          <p className="mt-1 text-sm text-muted">Three months or more since their last one.</p>
          <ul className="mt-4 space-y-2">
            {reportsDue.map((r) => {
              const person = clients.find((c) => c.client_id === r.clientId)
              return (
                <li key={r.clientId}>
                  <Link
                    href={`/dashboard/clients/${r.clientId}/report`}
                    className="block min-h-11 rounded-lg border border-border bg-elevated px-4 py-2 text-sm transition-[transform,border-color] duration-100 ease-out hover:border-border-strong active:scale-[0.99]"
                  >
                    <span className="block truncate text-fg">{person?.name || person?.email || 'A client'}</span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {r.lastSentOn ? `Last report ${dateText(r.lastSentOn)}` : `No report yet · training since ${dateText(r.firstTrainedOn)}`}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {formVideos.length > 0 && (
        <Link
          href="/dashboard/workouts"
          className="flex items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-card px-4 py-3 text-sm transition-colors hover:border-brand/60 sm:px-6"
        >
          <span className="text-fg">
            <span className="font-medium tabular-nums text-brand">{formVideos.length}</span> form
            check{formVideos.length === 1 ? '' : 's'} waiting on you
          </span>
          <span className="shrink-0 text-xs text-accent">Review →</span>
        </Link>
      )}

      {/* Churn risk sits under the request queue: requests have a client waiting on an
          answer, this is important but not time-critical in the same way. */}
      <RenewalRadar rows={radar} nowIso={nowIso} />

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">Upcoming sessions</h2>
        {/* Booking lives with the sessions it creates, not in a separate screen — the
            trainer is already here reading the diary when he decides to add to it. */}
        <BookClientForm
          clients={clients.map((c) => ({
            id: c.client_id,
            name: c.name ?? c.email ?? 'Client',
            balance: c.balance,
          }))}
          locations={locations
            .filter((l) => l.is_active)
            .map((l) => ({ id: l.id, name: l.name }))}
        />
        {confirmed.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            {laterCount > 0 ? 'Nothing in the next two weeks.' : 'No confirmed sessions yet.'}
          </p>
        ) : (
          <TrainerSessionList rows={confirmed} />
        )}
        {laterCount > 0 && (
          <p className="mt-3 text-xs text-subtle">
            {`${laterCount} more booked after ${formatProgramDate(studioDateOf(windowEndIso))}. Each client's page lists all of theirs.`}
          </p>
        )}
      </section>

    </>
  )
}
