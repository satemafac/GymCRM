// The tenant policy blob, read in one place.
//
// `tenants.policies` is jsonb so Phase 0 needn't model it fully, which means every reader has
// to agree on the key names and the fallbacks. Until now there were two readers, both in SQL,
// both spelling out `coalesce((t.policies ->> 'cancellation_window_hours')::integer, 24)`.
// These defaults must stay in step with those.

/** Matches the SQL fallback in cancel_booking / cancellation_window_hours. */
export const DEFAULT_CANCELLATION_WINDOW_HOURS = 24

/** The trainer's stated policy: a one-off package is good for 90 days. */
export const DEFAULT_CREDIT_VALIDITY_DAYS = 90

export type TenantPolicies = {
  cancellationWindowHours: number
  creditValidityDays: number
}

function intOrFallback(value: unknown, fallback: number, min: number): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(n) && n >= min ? n : fallback
}

export function readPolicies(raw: unknown): TenantPolicies {
  const p = (raw ?? {}) as Record<string, unknown>
  return {
    // Zero is a real answer here — "cancel any time, no penalty".
    cancellationWindowHours: intOrFallback(
      p.cancellation_window_hours,
      DEFAULT_CANCELLATION_WINDOW_HOURS,
      0,
    ),
    // Zero is NOT a real answer here: it would expire every purchase the night it was made.
    // set_tenant_policies refuses it, but a hand-edited blob shouldn't be able to either.
    creditValidityDays: intOrFallback(p.credit_validity_days, DEFAULT_CREDIT_VALIDITY_DAYS, 1),
  }
}

// Whether a client cancelling at `nowMs` forfeits the credit. The same test cancel_booking
// applies, which is what actually decides: timely only while now <= starts_at - window, so
// exactly on the line is still in time, and a zero window is late only once the session has
// started. Staff cancels are always timely and never ask this.
export function isLateCancel(startsAtIso: string, nowMs: number, windowHours: number): boolean {
  return nowMs > Date.parse(startsAtIso) - windowHours * 3_600_000
}

// The deadline a purchase made right now would carry. Package-level validity wins over the
// tenant default, so a "12-month transformation" package can outlive the standard 90 days
// without changing the policy for everyone.
export function creditDeadlineFrom(
  now: Date,
  packageValidityDays: number | null | undefined,
  tenantPolicies: TenantPolicies,
): string {
  const days =
    packageValidityDays && packageValidityDays > 0
      ? packageValidityDays
      : tenantPolicies.creditValidityDays
  const d = new Date(now)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString()
}
