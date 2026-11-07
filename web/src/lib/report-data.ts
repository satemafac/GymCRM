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

const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number)
  // Noon UTC so the formatter can never land on the previous month at a timezone edge.
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(
    new Date(Date.UTC(y, m - 1, 15, 12)),
  )
}

/**
 * The last `monthCount` months on the studio's calendar, most recent first, counted in the
 * database (`business_report`, 20261107000002). Read as rows, six months of a busy studio's
 * bookings pass PostgREST's 1000-row cap and the counts come out short without an error.
 *
 * Months with no activity are included as zeroes rather than skipped — a gap in a revenue
 * chart should read as "nothing happened", not as a month that doesn't exist.
 *
 * Null when the report cannot be read. The Business page holds his settings too, so a failure
 * here must not take the page down — and must not pass for a month of zeroes either.
 */
export async function getReport(
  db: DB,
  tenantId: string,
  nowIso: string,
  monthCount = 6,
): Promise<ReportSummary | null> {
  const { data, error } = await db.rpc('business_report', {
    _tenant: tenantId,
    _now: nowIso,
    _months: monthCount,
    _time_zone: STUDIO_TIME_ZONE,
  })
  if (error || !data) {
    console.error('business_report', error?.message ?? 'no report (not staff?)')
    return null
  }
  const r = data as {
    months: { month: string; revenue_cents: number; delivered: number; unmarked: number; no_shows: number }[]
    outstanding_credits: number
  }
  const months: MonthRow[] = r.months.map((m) => ({
    month: m.month,
    label: monthLabel(m.month),
    revenueCents: Number(m.revenue_cents),
    sessionsDelivered: Number(m.delivered),
    sessionsUnmarked: Number(m.unmarked),
    noShows: Number(m.no_shows),
  }))

  return {
    months,
    totalRevenueCents: months.reduce((n, m) => n + m.revenueCents, 0),
    totalSessions: months.reduce((n, m) => n + m.sessionsDelivered, 0),
    outstandingCredits: Number(r.outstanding_credits),
    monthCount,
  }
}
