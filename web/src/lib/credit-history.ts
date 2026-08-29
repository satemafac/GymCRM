import type { SupabaseClient } from '@supabase/supabase-js'
import { formatDateTime } from '@/lib/utils'

type Db = SupabaseClient

export type CreditEntryType =
  | 'purchase'
  | 'subscription_grant'
  | 'booking_deduct'
  | 'cancel_restore'
  | 'decline_restore'
  | 'late_cancel_forfeit'
  | 'no_show_forfeit'
  | 'manual_adjust'
  | 'import'
  | 'expire'
  | 'refund'

export type CreditEntry = {
  id: string
  amount: number
  type: CreditEntryType
  balanceAfter: number
  note: string | null
  createdAt: string
  /** Null when the movement was server-authored — the expiry sweep, or a Stripe webhook. */
  createdBy: string | null
}

// What each movement is called in plain language. The enum names are engine vocabulary;
// a client reading their own history should see "Session booked", not "booking_deduct".
const LABELS: Record<CreditEntryType, string> = {
  purchase: 'Package purchased',
  subscription_grant: 'Membership renewed',
  booking_deduct: 'Session booked',
  cancel_restore: 'Cancelled in time — returned',
  decline_restore: 'Request declined — returned',
  late_cancel_forfeit: 'Late cancellation',
  no_show_forfeit: 'No-show',
  manual_adjust: 'Adjusted by your trainer',
  import: 'Balance imported',
  expire: 'Expired',
  refund: 'Refunded',
}

export function creditLabel(type: CreditEntryType): string {
  return LABELS[type] ?? type
}

// Forfeits are logged as ZERO-amount markers — the credit was already deducted when the
// session was booked, and the forfeit is the decision not to give it back. Rendering "+0"
// would be meaningless, so those rows say what happened instead of showing a number.
export function isForfeit(entry: CreditEntry): boolean {
  return entry.amount === 0
}

export function creditAmountLabel(entry: CreditEntry): string {
  if (isForfeit(entry)) return 'forfeited'
  return entry.amount > 0 ? `+${entry.amount}` : `${entry.amount}`
}

export function creditWhen(entry: CreditEntry): string {
  return formatDateTime(entry.createdAt)
}

/**
 * One client's credit movements, newest first.
 *
 * Every change to a balance has been written here since Phase 1 and nothing has ever shown
 * it — the ledger existed purely as an audit trail nobody could read. This is the reader.
 * Goes through the caller's own client, so `credit_ledger_select` decides who sees what: a
 * client (or their guardian) sees their own, staff see anyone in their tenant.
 */
export async function getCreditHistory(
  db: Db,
  tenantId: string,
  clientId: string,
  limit = 50,
): Promise<CreditEntry[]> {
  const { data } = await db
    .from('credit_ledger')
    .select('id, amount, type, balance_after, note, created_at, created_by')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(limit)

  return (data ?? []).map((r) => ({
    id: r.id as string,
    amount: Number(r.amount ?? 0),
    type: r.type as CreditEntryType,
    balanceAfter: Number(r.balance_after ?? 0),
    note: (r.note as string | null) ?? null,
    createdAt: r.created_at as string,
    createdBy: (r.created_by as string | null) ?? null,
  }))
}
