import { STUDIO_TIME_ZONE } from '@/lib/utils'
import type { createClient } from '@/lib/supabase/server'

type DB = Awaited<ReturnType<typeof createClient>>

// Revenue and sessions, by month.
//
// Read-only and derived entirely from what the ledger already holds — no new tables, and
// nothing here can change a number, only report one. Runs through the caller's RLS-scoped
// client, so a client session would see nothing; the page is staff-gated anyway.
//
// Deliberately NOT an accounting report. It answers the two questions a trainer actually asks
// out loud — "what did I make" and "how many sessions did I deliver" — and says plainly what
// it excludes rather than quietly rolling everything into one number.

export type MonthRow = {
  /** "2026-08" — sortable, and the key the UI formats. */
  month: string
  label: string
  revenueCents: number
  /** Sessions actually delivered: completed, not merely booked. */
  sessionsDelivered: number
  /** Booked and in the past but never marked completed — work that may be unrecorded. */
  sessionsUnmarked: number
  noShows: number
}

export type ReportSummary = {
  months: MonthRow[]
  /** Totals across the window shown. */
  totalRevenueCents: number
  totalSessions: number
  /** Credits clients have paid for and not yet used — a liability, not income. */
  outstandingCredits: number
  /** How many months the window covers. */
  monthCount: number
}

const monthKey = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: STUDIO_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).format(new Date(iso))

const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number)
  // Noon UTC so the formatter can never land on the previous month at a timezone edge.
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(
    new Date(Date.UTC(y, m - 1, 15, 12)),
  )
}

/**
 * The last `monthCount` months, most recent first.
 *
 * Months with no activity are included as zeroes rather than skipped — a gap in a revenue
 * chart should read as "nothing happened", not as a month that doesn't exist.
 */
export async function getReport(
  db: DB,
  tenantId: string,
  nowIso: string,
  monthCount = 6,
): Promise<ReportSummary> {
  const now = new Date(nowIso)
  const since = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (monthCount - 1), 1, 0, 0, 0),
  )

  const [{ data: orders }, { data: bookings }, { data: balances }] = await Promise.all([
    // Paid only. A pending order is a checkout someone abandoned, and counting it as revenue
    // would flatter every month with an abandoned cart in it.
    db
      .from('orders')
      .select('amount_cents, created_at')
      .eq('tenant_id', tenantId)
      .eq('status', 'paid')
      .gte('created_at', since.toISOString()),
    db
      .from('bookings')
      .select('status, starts_at')
      .eq('tenant_id', tenantId)
      .gte('starts_at', since.toISOString()),
    db.from('credit_balances').select('balance').eq('tenant_id', tenantId),
  ])

  const empty = (): Omit<MonthRow, 'month' | 'label'> => ({
    revenueCents: 0,
    sessionsDelivered: 0,
    sessionsUnmarked: 0,
    noShows: 0,
  })

  const byMonth = new Map<string, ReturnType<typeof empty>>()
  for (let i = 0; i < monthCount; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 15, 12))
    byMonth.set(monthKey(d.toISOString()), empty())
  }

  for (const o of orders ?? []) {
    const bucket = byMonth.get(monthKey(o.created_at as string))
    if (bucket) bucket.revenueCents += Number(o.amount_cents ?? 0)
  }

  for (const b of bookings ?? []) {
    const bucket = byMonth.get(monthKey(b.starts_at as string))
    if (!bucket) continue
    const status = b.status as string
    if (status === 'completed') bucket.sessionsDelivered++
    else if (status === 'no_show') bucket.noShows++
    // Confirmed, in the past, and never marked: the trainer ran it and forgot to tick it, or
    // it silently didn't happen. Surfaced separately so "sessions delivered" stays honest
    // rather than being quietly inflated by unresolved bookings.
    else if (status === 'confirmed' && new Date(b.starts_at as string) < now) {
      bucket.sessionsUnmarked++
    }
  }

  const months: MonthRow[] = [...byMonth.entries()]
    .map(([month, v]) => ({ month, label: monthLabel(month), ...v }))
    .sort((a, b) => b.month.localeCompare(a.month))

  return {
    months,
    totalRevenueCents: months.reduce((n, m) => n + m.revenueCents, 0),
    totalSessions: months.reduce((n, m) => n + m.sessionsDelivered, 0),
    outstandingCredits: (balances ?? []).reduce((n, b) => n + Number(b.balance ?? 0), 0),
    monthCount,
  }
}
