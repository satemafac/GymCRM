'use client'

import { useActionState, useState } from 'react'
import {
  createPackage,
  deletePackage,
  sendPackageOffer,
  setPackageActive,
  updatePackage,
  withdrawPackageOffer,
  type ActionState,
} from '@/app/actions/scheduling'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn, STUDIO_TIME_ZONE } from '@/lib/utils'
import { RowAction } from './row-action'
import type { PackageRow } from '@/lib/scheduling-data'
import type { SentOffer } from '@/lib/package-offers'
import { hasNoSessions, packageDetail } from '@/lib/package-text'
import { audienceText, parseShownTo, SHOWN_TO_OPTIONS, shownToValue } from '@/lib/package-audience'

type Client = { id: string; name: string }

/**
 * The trainer's packages (O22, his email of 2026-11-05): each one in the shop or hidden from it,
 * editable, removable while nobody has bought it, and sendable to one client — which is how a
 * hidden package is sold. Below them, a new one.
 */
export function PackageManager({
  packages,
  inUse,
  offers,
  clients,
}: {
  packages: PackageRow[]
  /** Packages somebody has bought: they can be hidden, never removed. */
  inUse: string[]
  /** Offers still waiting on their client. */
  offers: SentOffer[]
  clients: Client[]
}) {
  return (
    <div className="space-y-4">
      {packages.length > 0 && (
        <ul className="space-y-2">
          {packages.map((p) => (
            <PackageItem
              key={p.id}
              pkg={p}
              bought={inUse.includes(p.id)}
              offers={offers.filter((o) => o.packageId === p.id)}
              clients={clients}
            />
          ))}
        </ul>
      )}
      <CreatePackageForm />
    </div>
  )
}

// One wording with the shop and the offer notice (lib/package-text): "Online coaching" when it has no sessions.
const detail = (p: PackageRow) => packageDetail(p)

const sentOn = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: STUDIO_TIME_ZONE }).format(new Date(iso))

function PackageItem({ pkg, bought, offers, clients }: { pkg: PackageRow; bought: boolean; offers: SentOffer[]; clients: Client[] }) {
  const [panel, setPanel] = useState<'edit' | 'send' | null>(null)
  const toggle = (next: 'edit' | 'send') => setPanel((cur) => (cur === next ? null : next))
  const tab = (on: boolean) =>
    cn(
      // Matched to MiniSubmit, which draws the row's other buttons.
      'inline-flex min-h-11 cursor-pointer items-center rounded-lg border px-3 py-1.5 text-sm font-medium transition-[transform,border-color,color] duration-150 active:scale-[0.98]',
      on ? 'border-brand/60 text-fg' : 'border-border text-muted hover:border-border-strong hover:text-fg',
    )

  return (
    <li className="rounded-lg border border-border bg-elevated px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <p className="text-sm font-medium text-fg">{pkg.name}</p>
          <p className="text-xs tabular-nums text-muted">{detail(pkg)}</p>
          <p className="text-xs text-subtle">{`For ${audienceText(pkg).charAt(0).toLowerCase()}${audienceText(pkg).slice(1)}`}</p>
          {pkg.description && <p className="mt-1 text-xs text-subtle">{pkg.description}</p>}
        </div>
        <span
          className={cn(
            'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs',
            pkg.is_active ? 'border-brand/40 text-brand' : 'border-border text-muted',
          )}
        >
          {pkg.is_active ? 'In the shop' : 'Hidden from the shop'}
        </span>
      </div>

      {offers.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label={`Sent and waiting: ${pkg.name}`}>
          {offers.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>{`Sent to ${o.clientName} · ${sentOn(o.sentAt)} · not bought yet`}</span>
              <RowAction action={withdrawPackageOffer} id={o.id} label="Withdraw" />
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={tab(panel === 'edit')} aria-expanded={panel === 'edit'} onClick={() => toggle('edit')}>
          Edit
        </button>
        <button type="button" className={tab(panel === 'send')} aria-expanded={panel === 'send'} onClick={() => toggle('send')}>
          Send to a client
        </button>
        <RowAction
          action={setPackageActive}
          id={pkg.id}
          label={pkg.is_active ? 'Hide from shop' : 'Show in shop'}
          extra={{ isActive: String(!pkg.is_active) }}
        />
        {/* Bought before: its sales and the client's credit history name it, so it stays. */}
        {!bought && (
          <RowAction
            action={deletePackage}
            id={pkg.id}
            label="Remove"
            tone="danger"
            confirm={{
              title: `Remove ${pkg.name}?`,
              message: `Nobody has bought it, so nothing else changes${offers.length ? ' — the offers waiting on it are withdrawn' : ''}. This can’t be undone.`,
              confirmLabel: 'Remove',
            }}
          />
        )}
      </div>

      {panel === 'edit' && <EditPackageForm pkg={pkg} onDone={() => setPanel(null)} />}
      {panel === 'send' && <SendPackageForm pkg={pkg} clients={clients} />}
    </li>
  )
}

/**
 * Every field in state: React resets a form once its action has run, refused or not, and a
 * select or checkbox does not survive that (CLAUDE.md) — so the reset is cancelled.
 */
function EditPackageForm({ pkg, onDone }: { pkg: PackageRow; onDone: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(updatePackage, undefined)
  useActionRefresh(state)
  const isSub = pkg.kind === 'subscription'
  const [name, setName] = useState(pkg.name)
  const [description, setDescription] = useState(pkg.description ?? '')
  const [sessions, setSessions] = useState(hasNoSessions(pkg.session_count) ? '' : String(pkg.session_count))
  const [price, setPrice] = useState((pkg.price_cents / 100).toFixed(2))
  const [interval, setBillingInterval] = useState(pkg.interval ?? 'month')
  const [validity, setValidity] = useState(pkg.credit_validity_days ? String(pkg.credit_validity_days) : '')
  const [programming, setProgramming] = useState(pkg.grants_programming)
  const [shownTo, setShownTo] = useState(shownToValue(pkg.shown_to))
  const cents = Math.round((Number(price) || 0) * 100)
  const id = (f: string) => `pkg-${pkg.id}-${f}`

  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="mt-3 grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={pkg.id} />
      <input type="hidden" name="priceCents" value={cents} />
      <div className="sm:col-span-2">
        <Label htmlFor={id('name')}>Name</Label>
        <Input id={id('name')} name="name" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <Label htmlFor={id('count')}>Sessions{isSub ? ' per cycle' : ''}</Label>
        <Input id={id('count')} name="sessionCount" type="number" min="0" placeholder="None — online" value={sessions} onChange={(e) => setSessions(e.target.value)} />
        <p className="mt-1 text-xs text-subtle">Leave blank for online coaching.</p>
      </div>
      <div>
        <Label htmlFor={id('price')}>Price (USD)</Label>
        <Input id={id('price')} type="number" min="0" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} />
      </div>
      {isSub ? (
        <div>
          <Label htmlFor={id('interval')}>Billing interval</Label>
          <Select id={id('interval')} name="interval" className={selectClass} value={interval} onChange={(e) => setBillingInterval(e.target.value)}>
            <option value="month">Monthly</option>
            <option value="week">Weekly</option>
          </Select>
        </div>
      ) : hasNoSessions(Number(sessions)) ? null : (
        <div>
          <Label htmlFor={id('validity')}>Expires after (days)</Label>
          <Input
            id={id('validity')}
            name="creditValidityDays"
            type="number"
            min="1"
            max="3650"
            placeholder="Uses your policy"
            className="tabular-nums"
            value={validity}
            onChange={(e) => setValidity(e.target.value)}
          />
        </div>
      )}
      <div className="sm:col-span-2">
        <Label htmlFor={id('desc')}>Description (optional)</Label>
        <Input id={id('desc')} name="description" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <ShownToField id={id('shown')} value={shownTo} onChange={setShownTo} sessions={sessions} />
      <label className="flex cursor-pointer items-start gap-2 sm:col-span-2">
        <input
          type="checkbox"
          name="grantsProgramming"
          checked={programming}
          onChange={(e) => setProgramming(e.target.checked)}
          className="mt-1 h-4 w-4 cursor-pointer accent-brand"
        />
        <span className="text-sm text-muted">
          <span className="text-fg">Unlocks programming</span> — buying this switches an in-person client to hybrid.
        </span>
      </label>
      <p className="text-xs text-subtle sm:col-span-2">
        {isSub
          ? 'New subscribers get these terms. Anyone already subscribed keeps their price and sessions.'
          : 'New purchases get these terms. Anyone who already bought keeps what they paid for.'}
      </p>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Save</MiniSubmit>
        <button type="button" onClick={onDone} className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg">
          Close
        </button>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
      </div>
    </form>
  )
}

function SendPackageForm({ pkg, clients }: { pkg: PackageRow; clients: Client[] }) {
  const [state, action] = useActionState<ActionState, FormData>(sendPackageOffer, undefined)
  useActionRefresh(state)
  const [clientId, setClientId] = useState('')
  const id = `pkg-${pkg.id}-client`

  if (clients.length === 0) return <p className="mt-3 border-t border-border pt-3 text-sm text-muted">No clients on your roster yet.</p>
  return (
    <form action={action} className="mt-3 space-y-3 border-t border-border pt-3">
      <input type="hidden" name="packageId" value={pkg.id} />
      <div>
        <Label htmlFor={id}>Client</Label>
        <Select id={id} name="clientId" required className={selectClass} value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="" disabled>
            Pick a client
          </option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <p className="mt-1 text-xs text-subtle">
          {pkg.is_active
            ? 'It goes on their screen and they’re told. It’s in the shop for everyone else as well.'
            : 'It goes on their screen and they’re told. It stays hidden from the shop, so only they can buy it.'}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Send</MiniSubmit>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
      </div>
    </form>
  )
}

function CreatePackageForm() {
  const [state, action] = useActionState<ActionState, FormData>(createPackage, undefined)
  const [price, setPrice] = useState('')
  const [kind, setKind] = useState('package')
  // Blank is a package with no sessions: online coaching (O30, his email of 2026-11-26).
  const [sessions, setSessions] = useState('')
  const [shownTo, setShownTo] = useState('auto')
  const cents = Math.round((Number(price) || 0) * 100)

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="priceCents" value={cents} />
      <div className="sm:col-span-2">
        <Label htmlFor="pkg-name">Package name</Label>
        <Input id="pkg-name" name="name" placeholder="10-session pack" required />
      </div>
      <div>
        <Label htmlFor="pkg-kind">Type</Label>
        <Select id="pkg-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className={selectClass}>
          <option value="package">One-off package</option>
          <option value="subscription">Subscription</option>
        </Select>
      </div>
      {kind === 'subscription' && (
        <div>
          <Label htmlFor="pkg-interval">Billing interval</Label>
          <Select id="pkg-interval" name="interval" defaultValue="month" className={selectClass}>
            <option value="month">Monthly</option>
            <option value="week">Weekly</option>
          </Select>
        </div>
      )}
      <div>
        <Label htmlFor="pkg-count">Sessions {kind === 'subscription' ? 'per cycle' : ''}</Label>
        <Input
          id="pkg-count"
          name="sessionCount"
          type="number"
          min="0"
          placeholder="None — online"
          value={sessions}
          onChange={(e) => setSessions(e.target.value)}
        />
        <p className="mt-1 text-xs text-subtle">Leave blank for online coaching.</p>
      </div>
      <div>
        <Label htmlFor="pkg-price">Price (USD)</Label>
        <Input
          id="pkg-price"
          type="number"
          min="0"
          step="0.01"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="120.00"
          required
        />
      </div>
      {/* Only meaningful for one-off packages: subscription credits don't expire while
          the client is paying, so a validity on a subscription would never fire. The
          column has existed since Phase 1 with no input, so every package ever created
          was saved with a null validity and nothing could expire. */}
      {kind === 'package' && !hasNoSessions(Number(sessions)) && (
        <div>
          <Label htmlFor="pkg-validity">Expires after (days)</Label>
          <Input
            id="pkg-validity"
            name="creditValidityDays"
            type="number"
            min="1"
            max="3650"
            placeholder="Uses your policy"
            className="tabular-nums"
          />
        </div>
      )}
      <div className="sm:col-span-2">
        <Label htmlFor="pkg-desc">Description (optional)</Label>
        <Input id="pkg-desc" name="description" />
      </div>
      <ShownToField id="pkg-shown" value={shownTo} onChange={setShownTo} sessions={sessions} />
      <label className="flex cursor-pointer items-start gap-2 sm:col-span-2">
        <input type="checkbox" name="grantsProgramming" className="mt-1 h-4 w-4 cursor-pointer accent-brand" />
        <span className="text-sm text-muted">
          <span className="text-fg">Unlocks programming</span> — buying this switches an
          in-person client to hybrid, so they get workouts. Never removes access.
        </span>
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <MiniSubmit className="border border-border text-muted hover:border-border-strong hover:text-fg">
          Create package
        </MiniSubmit>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
      </div>
    </form>
  )
}

/**
 * Who sees a package in the shop (his email of 2026-12-02): online clients only online packages,
 * in-person and hybrid clients theirs. "Matches its sessions" is the default and says which, live,
 * from the Sessions field above it. A controlled `Select`, so a refused save keeps the choice.
 */
function ShownToField({ id, value, onChange, sessions }: { id: string; value: string; onChange: (v: string) => void; sessions: string }) {
  const who = audienceText({ session_count: Number(sessions) || 0, shown_to: parseShownTo(value) })
  return (
    <div className="sm:col-span-2">
      <Label htmlFor={id}>Who sees it in the shop</Label>
      <Select id={id} name="shownTo" className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {SHOWN_TO_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      <p className="mt-1 text-xs text-subtle">
        {`${who} see it. A client you haven’t marked in person, hybrid or online sees every package, and one you send to a client always reaches them.`}
      </p>
    </div>
  )
}
