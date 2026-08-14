// Who is allowed to claim a push endpoint.
//
// Pulled out of the server action deliberately: the rule is pure, and the RLS-backed suites
// cannot reach it — `push_subscriptions` is written with the service role, so every boundary
// here is enforced in code rather than by a policy. Leaving it inline meant a security check
// with no test, which is how the hole got in.
//
// The hole: the upsert conflicted on `endpoint` alone, so any signed-in caller could post
// somebody else's endpoint and take ownership of the row — silencing that user's
// notifications and having their own pushed to that user's device.

export type StoredSubscription = { profile_id: string; p256dh: string; auth: string }
export type IncomingSubscription = { p256dh: string; auth: string }

/**
 * May `profileId` write this endpoint's row?
 *
 * Re-pointing an endpoint someone else owns is legitimate for exactly one case — a SHARED
 * BROWSER, one device with two logins — and that case is provable rather than assumed:
 * `pushManager.subscribe()` hands back the existing subscription unchanged, so the same
 * endpoint carries the same keys. Unsubscribing changes both together. Matching keys
 * therefore mean the caller genuinely holds this subscription instead of having guessed
 * (or harvested) the endpoint URL.
 */
export function mayClaimEndpoint(
  existing: StoredSubscription | null,
  incoming: IncomingSubscription,
  profileId: string,
): boolean {
  if (!existing) return true
  if (existing.profile_id === profileId) return true
  return existing.p256dh === incoming.p256dh && existing.auth === incoming.auth
}
