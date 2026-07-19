import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getSessionContext } from '@/lib/auth-context'
import { finalizeSignup } from '@/lib/finalize-signup'
import { createClient } from '@/lib/supabase/server'
import { formatDateTime } from '@/lib/utils'
import {
  getClientBalance,
  getClientBookings,
  getBookableSlots,
  getAssignedLocationId,
  getPackages,
  getLocations,
  getPendingRequests,
  getUpcomingConfirmed,
  getClients,
  getManagedClients,
  getNotifications,
  getSubscriptions,
  type BookingRow,
  type ClientRow,
  type SubscriptionRow,
} from '@/lib/scheduling-data'
import { isStripeConfigured } from '@/lib/stripe'
import { signOut } from '@/app/actions/auth'
import { approveBooking, cancelBooking, markNoShow, completeBooking } from '@/app/actions/booking'
import { InviteClientForm } from '@/components/invite-client-form'
import { CreateWorkspaceForm } from '@/components/create-workspace-form'
import { InstallPrompt } from '@/components/install-prompt'
import { RefreshControls } from '@/components/refresh-controls'
import { RequestSessionForm } from '@/components/booking/request-session-form'
import { SlotPicker } from '@/components/booking/slot-picker'
import { BuyPackages } from '@/components/booking/buy-packages'
import { BookingHistory } from '@/components/booking/booking-history'
import { AdjustCreditsForm } from '@/components/booking/adjust-credits-form'
import { AssignLocationForm } from '@/components/scheduling/assign-location-form'
import { TransitionButton } from '@/components/booking/transition-button'
import { DeclineChoice } from '@/components/booking/decline-choice'
import { AddDependentForm } from '@/components/family/add-dependent-form'
import { NotificationBell } from '@/components/notifications/notification-bell'
import { SubscriptionCard } from '@/components/booking/subscription-card'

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

// Roster shape: guardians at the top level with their dependents nested underneath.
// A dependent whose guardian isn't on this roster stands on its own.
function groupByGuardian(clients: ClientRow[]) {
  const onRoster = new Set(clients.map((c) => c.client_id))
  const dependentsOf = new Map<string, ClientRow[]>()
  for (const c of clients) {
    if (!c.managedBy || !onRoster.has(c.managedBy)) continue
    const arr = dependentsOf.get(c.managedBy)
    if (arr) arr.push(c)
    else dependentsOf.set(c.managedBy, [c])
  }
  return clients
    .filter((c) => !c.managedBy || !onRoster.has(c.managedBy))
    .map((client) => ({ client, dependents: dependentsOf.get(client.client_id) ?? [] }))
}

function ClientCard({
  client: c,
  locations,
  subscription,
  isDependent = false,
}: {
  client: ClientRow
  locations: Awaited<ReturnType<typeof getLocations>>
  subscription?: SubscriptionRow
  isDependent?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3">
      <div className="flex flex-col">
        <span className="text-sm font-medium text-fg">
          {c.name ?? c.email ?? 'Client'}
          {isDependent && (
            <span className="ml-2 rounded-full bg-card px-2 py-0.5 text-xs font-normal text-muted">
              family member
            </span>
          )}
        </span>
        <span className="text-xs tabular-nums text-muted">
          {c.balance} credit(s) · joined {formatDateTime(c.joinedAt)}
          {c.locationName ? ` · ${c.locationName}` : ''}
        </span>
        {subscription && (
          <span
            className={`mt-1 w-fit rounded-full px-2 py-0.5 text-xs font-medium ${
              subscription.status === 'past_due'
                ? 'bg-danger/15 text-danger'
                : 'bg-brand/15 text-brand'
            }`}
          >
            {subscription.status === 'past_due' ? 'Payment failed' : 'Subscribed'} ·{' '}
            {subscription.sessionsPerCycle}/cycle
            {subscription.currentPeriodEnd
              ? ` · renews ${new Date(subscription.currentPeriodEnd).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })}`
              : ''}
          </span>
        )}
      </div>
      <div className="flex flex-col items-end gap-2">
        <AdjustCreditsForm clientId={c.client_id} />
        <AssignLocationForm
          key={c.locationId ?? 'none'}
          clientId={c.client_id}
          currentLocationId={c.locationId}
          locations={locations}
        />
        {!isDependent && (
          <details className="text-right">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center px-1 text-xs text-muted transition-colors hover:text-fg">
              + Family member
            </summary>
            <div className="mt-2">
              <AddDependentForm guardianId={c.client_id} />
            </div>
          </details>
        )}
      </div>
    </div>
  )
}

function When({ row }: { row: BookingRow }) {
  return (
    <span className="text-sm text-fg">
      {formatDateTime(row.starts_at)}
      {row.locationName ? <span className="text-muted"> · {row.locationName}</span> : null}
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
  const tenantName = ctx.active.tenants?.name
  const notifications = await getNotifications(supabase, tenantId)

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-8 sm:space-y-6 sm:px-6 sm:py-12">
      {/* Wraps: the title plus four controls do not fit on a 375px phone, and without
          flex-wrap they widened the whole page and forced horizontal scroll. */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{tenantName}</p>
          <h1 className="text-2xl font-medium text-fg">
            {ctx.isCoach ? 'Trainer dashboard' : 'My sessions'}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <NotificationBell items={notifications.items} unread={notifications.unread} />
          <RefreshControls />
          {ctx.isCoach && (
            <Link
              href="/dashboard/scheduling"
              className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              Scheduling setup
            </Link>
          )}
          <InstallPrompt />
          <form action={signOut}>
            <button
              type="submit"
              className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      {ctx.isCoach ? (
        <TrainerView supabase={supabase} tenantId={tenantId} tenantName={tenantName} />
      ) : (
        <ClientView
          supabase={supabase}
          tenantId={tenantId}
          userId={ctx.profileId}
          requestedClientId={client}
          checkout={checkout}
        />
      )}
    </main>
  )
}

// --- Client -----------------------------------------------------------------

async function ClientView({
  supabase,
  tenantId,
  userId,
  requestedClientId,
  checkout,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>
  tenantId: string
  userId: string
  requestedClientId?: string
  checkout?: string
}) {
  // A guardian can act as themselves or any dependent they manage. Only ids in this
  // list are honoured, so a hand-typed ?client= can't reach someone else's schedule.
  const managed = await getManagedClients(supabase, tenantId, userId)
  const activeId =
    requestedClientId && managed.some((m) => m.id === requestedClientId) ? requestedClientId : userId
  const isSelf = activeId === userId
  const activeName = managed.find((m) => m.id === activeId)?.name ?? 'Me'

  const assignedLocationId = await getAssignedLocationId(supabase, tenantId, activeId)
  const [balance, { upcoming, past }, { slots, configured }, allPackages, subscriptions] =
    await Promise.all([
      getClientBalance(supabase, tenantId, activeId),
      getClientBookings(supabase, activeId),
      getBookableSlots(supabase, tenantId, assignedLocationId),
      getPackages(supabase, tenantId),
      getSubscriptions(supabase, tenantId, [activeId]),
    ])
  const packages = allPackages.filter((p) => p.is_active)
  const paymentsEnabled = isStripeConfigured()
  // Credits held against not-yet-approved requests (restored if the trainer declines).
  const pendingCount = upcoming.filter((b) => b.status === 'requested').length

  return (
    <>
      {checkout === 'success' && (
        <p className="rounded-lg border border-border bg-elevated px-4 py-3 text-sm text-brand">
          Payment received — your credits will appear here shortly.
        </p>
      )}
      {checkout === 'cancelled' && (
        <p className="rounded-lg border border-border bg-elevated px-4 py-3 text-sm text-muted">
          Checkout cancelled — no charge was made.
        </p>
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
            ? `Credits, schedule and payments below are ${isSelf ? 'yours' : `${activeName}'s`} — each family member is tracked separately.`
            : 'Add a family member to give them their own schedule, credits and payments.'}
        </p>
      </section>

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
      </section>

      {subscriptions.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-medium text-fg">
            {isSelf ? 'Your plan' : `${activeName}'s plan`}
          </h2>
          <SubscriptionCard subscriptions={subscriptions} />
        </section>
      )}

      {packages.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-medium text-fg">
            {isSelf ? 'Buy sessions' : `Buy sessions for ${activeName}`}
          </h2>
          <BuyPackages
            packages={packages}
            paymentsEnabled={paymentsEnabled}
            clientId={isSelf ? undefined : activeId}
          />
        </section>
      )}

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
            <RequestSessionForm clientId={isSelf ? undefined : activeId} />
          </div>
        )}
      </section>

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
                  <When row={b} />
                  <StatusBadge status={b.status} />
                </div>
                <TransitionButton
                  action={cancelBooking}
                  bookingId={b.id}
                  label="Cancel"
                  tone="danger"
                  confirm={{
                    title: 'Cancel this session?',
                    message: 'Your credit goes back to your balance and the time reopens.',
                    confirmLabel: 'Cancel session',
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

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
  tenantName,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>
  tenantId: string
  tenantName?: string
}) {
  const [pending, confirmed, clients, locations, subscriptions] = await Promise.all([
    getPendingRequests(supabase, tenantId),
    getUpcomingConfirmed(supabase, tenantId),
    getClients(supabase, tenantId),
    getLocations(supabase, tenantId),
    getSubscriptions(supabase, tenantId),
  ])
  // Staff see every subscription in the tenant (subscriptions_select grants role access),
  // so index them by client to badge the roster.
  const subByClient = new Map(subscriptions.map((s) => [s.clientId, s]))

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
                  <When row={b} />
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

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">Upcoming sessions</h2>
        {confirmed.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No confirmed sessions yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {confirmed.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-fg">{b.clientName ?? 'Client'}</span>
                  <When row={b} />
                </div>
                <div className="flex items-center gap-2">
                  <TransitionButton action={completeBooking} bookingId={b.id} label="Complete" tone="primary" />
                  <TransitionButton
                    action={markNoShow}
                    bookingId={b.id}
                    label="No-show"
                    tone="danger"
                    confirm={{
                      title: 'Mark as a no-show?',
                      message: 'The client keeps the charge — the credit is not returned.',
                      confirmLabel: 'Mark no-show',
                    }}
                  />
                  <TransitionButton
                    action={cancelBooking}
                    bookingId={b.id}
                    label="Cancel"
                    confirm={{
                      title: 'Cancel this session?',
                      message: 'The credit returns to the client and the time reopens.',
                      confirmLabel: 'Cancel session',
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">
          Clients
          {clients.length > 0 && <span className="ml-2 tabular-nums text-brand">{clients.length}</span>}
        </h2>
        {clients.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No clients yet. Invite one below to get started.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {groupByGuardian(clients).map(({ client, dependents }) => (
              <li key={client.client_id} className="space-y-2">
                <ClientCard
                  client={client}
                  locations={locations}
                  subscription={subByClient.get(client.client_id)}
                />
                {dependents.length > 0 && (
                  <ul className="ml-4 space-y-2 border-l border-border pl-4">
                    {dependents.map((d) => (
                      <li key={d.client_id}>
                        <ClientCard
                          client={d}
                          locations={locations}
                          subscription={subByClient.get(d.client_id)}
                          isDependent
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">Invite a client</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          They&apos;ll get a link to join {tenantName}.
        </p>
        <InviteClientForm />
      </section>
    </>
  )
}
