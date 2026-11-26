import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { formatDateTime, formatDay } from '@/lib/utils'
import {
  getClients,
  getLocations,
  getSubscriptions,
  type ClientRow,
  type SubscriptionRow,
} from '@/lib/scheduling-data'
import { InviteClientForm } from '@/components/invite-client-form'
import { AdjustCreditsForm } from '@/components/booking/adjust-credits-form'
import { CreditExpiryForm } from '@/components/booking/credit-expiry-form'
import { ClientTypeForm } from '@/components/clients/client-type-form'
import { hasProgrammingAccess, hasSessions } from '@/lib/client-type'
import { AssignLocationForm } from '@/components/scheduling/assign-location-form'
import { AddDependentForm } from '@/components/family/add-dependent-form'
import { getTags, getClientTagMap, type TagRow } from '@/lib/tag-data'
import { TagManager } from '@/components/clients/tag-manager'
import { ClientTags } from '@/components/clients/client-tags'
import { RemoveClient } from '@/components/clients/remove-client'
import { EmailComposer } from '@/components/clients/email-composer'
import { hasNoSessions } from '@/lib/package-text'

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
  allTags,
  attachedTags,
}: {
  client: ClientRow
  locations: Awaited<ReturnType<typeof getLocations>>
  subscription?: SubscriptionRow
  isDependent?: boolean
  allTags: TagRow[]
  attachedTags: string[]
}) {
  // items-start, not items-center: the controls column is taller than the name block, and
  // centring floated the credit/location controls above the client's name.
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* The name is the way in to this client's history — the roster answers "who and
            how many credits", the detail view answers "how are they actually doing". */}
        <Link
          href={`/dashboard/clients/${c.client_id}`}
          className="-mx-1 inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-medium text-fg transition-colors hover:text-brand"
        >
          {c.name ?? c.email ?? 'Client'}
          {isDependent && (
            <span className="ml-2 rounded-full bg-card px-2 py-0.5 text-xs font-normal text-muted">
              family member
            </span>
          )}
        </Link>
        <span className="text-xs tabular-nums text-muted">
          {/* An online client has no sessions to count (O29). Otherwise the deadline shows only
              when there's something to lose — a deadline against a zero balance is noise. */}
          {hasSessions(c.clientType)
            ? `${c.balance} credit(s)${c.balance > 0 && c.expiresAt ? ` · expires ${formatDay(c.expiresAt)}` : ''} · `
            : 'Online · '}
          joined{' '}
          {formatDateTime(c.joinedAt)}
          {c.locationName ? ` · ${c.locationName}` : ''}
        </span>
        {!hasProgrammingAccess(c.clientType) && (
          <span className="mt-1 w-fit rounded-full bg-card px-2 py-0.5 text-xs text-muted">
            No programming — in person only
          </span>
        )}
        {/* Tag chips sit with the identity, not the controls: they describe who this client
            is, and tapping one is a labelling action rather than an account change. */}
        <div className="mt-1">
          <RemoveClient clientId={c.client_id} name={c.name ?? c.email ?? 'this client'} />
        </div>
        <ClientTags
          clientId={c.client_id}
          clientName={c.name ?? c.email ?? 'this client'}
          allTags={allTags}
          attached={attachedTags}
        />
        {subscription && (
          <span
            className={`mt-1 w-fit rounded-full px-2 py-0.5 text-xs font-medium ${
              subscription.status === 'past_due'
                ? 'bg-danger/15 text-danger'
                : 'bg-brand/15 text-brand'
            }`}
          >
            {subscription.status === 'past_due' ? 'Payment failed' : 'Subscribed'}
            {hasNoSessions(subscription.sessionsPerCycle) ? ' · online' : ` · ${subscription.sessionsPerCycle}/cycle`}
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
        <ClientTypeForm clientId={c.client_id} clientType={c.clientType} />
        <AdjustCreditsForm clientId={c.client_id} />
        <CreditExpiryForm clientId={c.client_id} expiresAt={c.expiresAt} />
        <AssignLocationForm
          key={c.locationId ?? 'none'}
          clientId={c.client_id}
          currentLocationId={c.locationId}
          locations={locations}
        />
        {/* text-right aligns the summary only — the form inside is reset to the left so its
            field can use the full width instead of being pushed off the right edge. */}
        {!isDependent && (
          <details className="w-full text-right">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center px-1 text-xs text-muted transition-colors hover:text-fg">
              + Family member
            </summary>
            <div className="mt-2 text-left">
              <AddDependentForm guardianId={c.client_id} />
            </div>
          </details>
        )}
      </div>
    </div>
  )
}

export default async function ClientsPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')
  if (!ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const [clients, locations, subscriptions, tags, tagMap] = await Promise.all([
    getClients(supabase, tenantId),
    getLocations(supabase, tenantId),
    getSubscriptions(supabase, tenantId),
    getTags(supabase, tenantId),
    getClientTagMap(supabase, tenantId),
  ])
  const subByClient = new Map(subscriptions.map((s) => [s.clientId, s]))

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Clients</h1>

      <TagManager tags={tags} />

      <EmailComposer tags={tags} totalClients={clients.length} />

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-medium text-fg">
          Roster
          {clients.length > 0 && (
            <span className="ml-2 tabular-nums text-brand">{clients.length}</span>
          )}
        </h2>
        {clients.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No clients yet. Invite your first one below — they&apos;ll get a link to join.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {groupByGuardian(clients).map(({ client, dependents }) => (
              <li key={client.client_id} className="space-y-2">
                <ClientCard
                  client={client}
                  locations={locations}
                  subscription={subByClient.get(client.client_id)}
                  allTags={tags}
                  attachedTags={tagMap[client.client_id] ?? []}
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
                          allTags={tags}
                          attachedTags={tagMap[d.client_id] ?? []}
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
        <h2 className="text-lg font-medium text-fg">Invite people in</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          They&apos;ll each get their own link to join {ctx.active.tenants?.name}.
        </p>
        <InviteClientForm />
      </section>
    </>
  )
}
