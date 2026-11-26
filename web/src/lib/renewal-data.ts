import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { STUDIO_TIME_ZONE } from '@/lib/utils'
import { hasSessions, type ClientTypeValue } from '@/lib/client-type'
import type { createClient } from '@/lib/supabase/server'

type DB = Awaited<ReturnType<typeof createClient>>

// The renewal radar: which clients are about to run out, in one list.
//
// The roadmap's framing is that retention should be the product's job, not the trainer's
// memory — this is the mechanism. Everything here is derived from data the credit engine
// already maintains; the point is purely that nobody notices a client quietly reaching zero
// until they stop booking.

export type RadarReason = 'low_credits' | 'credits_expiring' | 'payment_problem'

export type RadarRow = {
  clientId: string
  name: string
  balance: number
  reason: RadarReason
  /** Human-readable specifics, e.g. "2 sessions left" or "payment failed". */
  detail: string
  /** True when an active subscription will top them up on its own. */
  autoRenews: boolean
  /** When this client was last nudged about credits, if ever. */
  lastNudgedAt: string | null
}

/** Clients at or below this are "running low". Two sessions is about a week's notice. */
const LOW_CREDIT_THRESHOLD = 2
/** Expiring credits inside this window are worth flagging. */
const EXPIRY_WINDOW_DAYS = 14
/** A client nudged inside this window shows as already reminded, so nobody gets spammed. */
const NUDGE_QUIET_DAYS = 7

/**
 * Who the trainer should chase, most urgent first.
 *
 * Deliberately does NOT include "subscription renews soon" — an active subscription topping
 * itself up is the system working, not a churn signal. What matters is running dry, credits
 * about to expire unused, and a payment that has actually failed.
 */
export async function getRenewalRadar(
  db: DB,
  tenantId: string,
  nowIso: string = new Date().toISOString(),
): Promise<RadarRow[]> {
  const horizon = new Date(new Date(nowIso).getTime() + EXPIRY_WINDOW_DAYS * 86400_000)
  const quietSince = new Date(new Date(nowIso).getTime() - NUDGE_QUIET_DAYS * 86400_000)

  const [{ data: members }, { data: balances }, { data: subs }] = await Promise.all([
    db
      .from('tenant_members')
      .select('user_id, profiles!inner(id, full_name, email, auth_user_id, managed_by, client_type)')
      .eq('tenant_id', tenantId)
      .eq('role', 'client')
      .eq('status', 'active'),
    db.from('credit_balances').select('client_id, balance, expires_at').eq('tenant_id', tenantId),
    db.from('subscriptions').select('client_id, status').eq('tenant_id', tenantId),
  ])

  type ProfileLite = {
    id: string
    full_name: string | null
    email: string | null
    auth_user_id: string | null
    managed_by: string | null
    client_type: ClientTypeValue | null
  }
  const clients = (members ?? [])
    .map((m) => (m as unknown as { profiles: ProfileLite }).profiles)
    .filter(Boolean)
  if (clients.length === 0) return []

  const balanceOf = new Map<string, number>(
    (balances ?? []).map((b) => [b.client_id as string, Number(b.balance ?? 0)]),
  )
  const subsOf = new Map<string, string[]>()
  for (const s of subs ?? []) {
    const list = subsOf.get(s.client_id as string) ?? []
    list.push(s.status as string)
    subsOf.set(s.client_id as string, list)
  }

  // Balances whose deadline lands inside the window. This used to read credit_ledger and
  // was always empty, because nothing ever set a grant-level expiry; the deadline now lives
  // on credit_balances (one per client, cleared while a subscription is active), which is
  // also the row the sweep acts on — so the radar and the thing it warns about read the
  // same field rather than two that could drift.
  const expiringOf = new Map<string, { amount: number; on: string }>()
  for (const b of balances ?? []) {
    const on = b.expires_at as string | null
    const amount = Number(b.balance ?? 0)
    if (!on || amount <= 0) continue
    if (on < nowIso || on > horizon.toISOString()) continue
    expiringOf.set(b.client_id as string, { amount, on })
  }

  // A dependent has no inbox of their own, so their nudge lands on the guardian — the same
  // rule notifications use. Look the reminder up against whoever actually received it.
  const targetOf = (p: ProfileLite) => (!p.auth_user_id && p.managed_by ? p.managed_by : p.id)
  // Read with the service role, deliberately, and narrowly.
  //
  // `notifications_select` grants a row to its recipient or their guardian — never to staff.
  // That is the right boundary: a client's bell is their own space, and a trainer has no
  // business reading it. But it also meant this query returned nothing when it ran as the
  // trainer, so "reminded 2d ago" never appeared and the quiet window never fired — the
  // trainer could chase the same client every day with no signal that they already had.
  //
  // So: scoped to this tenant, to the one type the trainer's own Remind button authored, and
  // to the quiet window, returning only WHEN it was sent. No message content crosses over.
  const { data: nudges } = await createAdminClient()
    .from('notifications')
    .select('recipient_id, created_at')
    .eq('tenant_id', tenantId)
    .eq('type', 'credits_low')
    .gte('created_at', quietSince.toISOString())
    .order('created_at', { ascending: false })
  const nudgedAt = new Map<string, string>()
  for (const n of nudges ?? []) {
    const id = n.recipient_id as string
    if (!nudgedAt.has(id)) nudgedAt.set(id, n.created_at as string)
  }

  // Pinned to the studio's clock. On Vercel (UTC) an expiry at 9pm ET otherwise renders as
  // the following day, and the trainer quotes the client a deadline that is a day out.
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: STUDIO_TIME_ZONE,
    })

  const rows: RadarRow[] = []
  for (const p of clients) {
    const balance = balanceOf.get(p.id) ?? 0
    const statuses = subsOf.get(p.id) ?? []
    const autoRenews = statuses.includes('active')
    // A CURRENT problem only. `subscriptions` keeps history, so a client who switched plans
    // has a canceled row sitting next to their active one — treating that as broken pinned a
    // paying customer to the top of the radar, permanently, over a cancellation that was just
    // them upgrading. past_due is checked first so a real failure isn't masked by wording.
    // past_due is a live failure — a card is being declined right now — so it counts even
    // alongside a second active subscription. A cancellation only counts when nothing is
    // still renewing.
    const broken = statuses.includes('past_due')
      ? 'past_due'
      : !autoRenews && statuses.includes('canceled')
        ? 'canceled'
        : undefined
    const exp = expiringOf.get(p.id)
    const base = {
      clientId: p.id,
      name: p.full_name || p.email || 'Client',
      balance,
      autoRenews,
      lastNudgedAt: nudgedAt.get(targetOf(p)) ?? null,
    }

    // One row per client, worst problem first: a failed payment outranks a low balance,
    // because the balance is about to stop refilling anyway.
    if (broken) {
      rows.push({
        ...base,
        reason: 'payment_problem',
        detail: broken === 'past_due' ? 'Subscription payment failed' : 'Subscription cancelled',
      })
    } else if (!hasSessions(p.client_type)) {
      // An online client has no sessions to run low on (O29): only a payment problem above
      // puts them on the radar — a monthly plan that stopped renewing is still churn.
      continue
    } else if (balance <= LOW_CREDIT_THRESHOLD) {
      rows.push({
        ...base,
        reason: 'low_credits',
        detail:
          balance === 0
            ? 'Out of sessions'
            : `${balance} session${balance === 1 ? '' : 's'} left`,
      })
    } else if (exp) {
      rows.push({
        ...base,
        reason: 'credits_expiring',
        detail: `${exp.amount} expire ${fmtDate(exp.on)}`,
      })
    }
  }

  const rank: Record<RadarReason, number> = {
    payment_problem: 0,
    low_credits: 1,
    credits_expiring: 2,
  }
  return rows.sort(
    (a, b) =>
      rank[a.reason] - rank[b.reason] ||
      Number(a.autoRenews) - Number(b.autoRenews) ||
      a.balance - b.balance ||
      a.name.localeCompare(b.name),
  )
}
