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
  type BookingRow,
} from '@/lib/scheduling-data'
import { isStripeConfigured } from '@/lib/stripe'
import { signOut } from '@/app/actions/auth'
import {
  approveBooking,
  declineBooking,
  cancelBooking,
  markNoShow,
  completeBooking,
} from '@/app/actions/booking'
import { InviteClientForm } from '@/components/invite-client-form'
import { CreateWorkspaceForm } from '@/components/create-workspace-form'
import { InstallPrompt } from '@/components/install-prompt'
import { RequestSessionForm } from '@/components/booking/request-session-form'
import { SlotPicker } from '@/components/booking/slot-picker'
import { BuyPackages } from '@/components/booking/buy-packages'
import { AdjustCreditsForm } from '@/components/booking/adjust-credits-form'
import { AssignLocationForm } from '@/components/scheduling/assign-location-form'
import { TransitionButton } from '@/components/booking/transition-button'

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
  searchParams: Promise<{ checkout?: string }>
}) {
  const { checkout } = await searchParams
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
                className="rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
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

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-12">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted">{tenantName}</p>
          <h1 className="text-2xl font-medium text-fg">
            {ctx.isCoach ? 'Trainer dashboard' : 'My sessions'}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {ctx.isCoach && (
            <Link
              href="/dashboard/scheduling"
              className="rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              Scheduling setup
            </Link>
          )}
          <InstallPrompt />
          <form action={signOut}>
            <button
              type="submit"
              className="rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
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
          userId={ctx.user.id}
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
  checkout,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>
  tenantId: string
  userId: string
  checkout?: string
}) {
  const assignedLocationId = await getAssignedLocationId(supabase, tenantId, userId)
  const [balance, { upcoming, past }, { slots, configured }, allPackages] = await Promise.all([
    getClientBalance(supabase, tenantId, userId),
    getClientBookings(supabase, userId),
    getBookableSlots(supabase, tenantId, assignedLocationId),
    getPackages(supabase, tenantId),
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

      <section className="rounded-2xl border border-border bg-card p-6">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-medium text-fg">Sessions remaining</h2>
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

      {packages.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-6">
          <h2 className="text-lg font-medium text-fg">Buy sessions</h2>
          <BuyPackages packages={packages} paymentsEnabled={paymentsEnabled} />
        </section>
      )}

      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="text-lg font-medium text-fg">Request a session</h2>
        {balance <= 0 ? (
          <p className="mt-2 text-sm text-muted">Add credits to book a session.</p>
        ) : configured ? (
          slots.length > 0 ? (
            <div className="mt-4">
              <p className="mb-3 text-sm text-muted">Pick an open time:</p>
              <SlotPicker slots={slots} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">
              No open times in the next two weeks. Check back soon.
            </p>
          )
        ) : (
          <div className="mt-4">
            <RequestSessionForm />
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-6">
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
                <TransitionButton action={cancelBooking} bookingId={b.id} label="Cancel" tone="danger" />
              </li>
            ))}
          </ul>
        )}
      </section>

      {past.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-6">
          <h2 className="text-lg font-medium text-fg">History</h2>
          <ul className="mt-4 space-y-2">
            {past.map((b) => (
              <li key={b.id} className="flex items-center justify-between px-1 py-1.5">
                <When row={b} />
                <StatusBadge status={b.status} />
              </li>
            ))}
          </ul>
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
  const [pending, confirmed, clients, locations] = await Promise.all([
    getPendingRequests(supabase, tenantId),
    getUpcomingConfirmed(supabase, tenantId),
    getClients(supabase, tenantId),
    getLocations(supabase, tenantId),
  ])

  return (
    <>
      <section className="rounded-2xl border border-border bg-card p-6">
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
                  <TransitionButton action={declineBooking} bookingId={b.id} label="Decline" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-6">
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
                  <TransitionButton action={markNoShow} bookingId={b.id} label="No-show" tone="danger" />
                  <TransitionButton action={cancelBooking} bookingId={b.id} label="Cancel" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="text-lg font-medium text-fg">
          Clients
          {clients.length > 0 && <span className="ml-2 tabular-nums text-brand">{clients.length}</span>}
        </h2>
        {clients.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No clients yet. Invite one below to get started.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {clients.map((c) => (
              <li
                key={c.client_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3"
              >
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-fg">{c.name ?? c.email ?? 'Client'}</span>
                  <span className="text-xs tabular-nums text-muted">
                    {c.balance} credit(s) · joined {formatDateTime(c.joinedAt)}
                    {c.locationName ? ` · ${c.locationName}` : ''}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <AdjustCreditsForm clientId={c.client_id} />
                  <AssignLocationForm
                    key={c.locationId ?? 'none'}
                    clientId={c.client_id}
                    currentLocationId={c.locationId}
                    locations={locations}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="text-lg font-medium text-fg">Invite a client</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          They&apos;ll get a link to join {tenantName}.
        </p>
        <InviteClientForm />
      </section>
    </>
  )
}
