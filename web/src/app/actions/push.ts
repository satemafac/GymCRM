'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { getSessionContext } from '@/lib/auth-context'
import { isAllowedEndpoint, mayClaimEndpoint } from '@/lib/push-ownership'

// Persist / remove a browser's web-push subscription.
//
// The row is written with the service role, but `profile_id` is bound to the AUTHENTICATED
// session — never to client input — so a caller can only ever register a device against their
// own profile. Admin (rather than an RLS-scoped write) is what lets a shared browser move its
// endpoint from one login to another: the endpoint is unique, and RLS on the previous owner's
// row would otherwise block re-pointing it.

type Subscription = { endpoint: string; p256dh: string; auth: string }

export async function savePushSubscription(
  sub: Subscription,
  userAgent?: string,
): Promise<{ error?: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }
  if (!sub?.endpoint || !sub.p256dh || !sub.auth) return { error: 'Invalid subscription.' }
  if (!isAllowedEndpoint(sub.endpoint)) return { error: 'Invalid subscription.' }

  const admin = createAdminClient()

  // Re-pointing an endpoint that belongs to someone else is only legitimate for a SHARED
  // BROWSER — one device, two logins. Prove that rather than assume it: the browser hands
  // back the same keys for the same endpoint (`pushManager.subscribe` returns the existing
  // subscription intact; unsubscribing changes both), so matching keys means the caller
  // genuinely holds this subscription.
  //
  // Without the check, `onConflict: 'endpoint'` trusted a caller-supplied string outright:
  // anyone signed in could post a victim's endpoint, take ownership of the row, and both
  // silence the victim's notifications and have their own pushed to the victim's device.
  const { data: existing } = await admin
    .from('push_subscriptions')
    .select('profile_id, p256dh, auth')
    .eq('endpoint', sub.endpoint)
    .maybeSingle()

  if (!mayClaimEndpoint(existing, sub, ctx.profileId)) {
    return { error: 'That subscription belongs to another account.' }
  }

  const { error } = await admin.from('push_subscriptions').upsert(
    {
      profile_id: ctx.profileId,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      user_agent: userAgent ?? null,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' },
  )
  if (error) return { error: error.message }
  return {}
}

export async function deletePushSubscription(endpoint: string): Promise<{ error?: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.user) return { error: 'You are not signed in.' }
  if (!endpoint) return {}

  const admin = createAdminClient()
  // Scope the delete to this user's own device even though admin bypasses RLS — a user must
  // not be able to tear down someone else's subscription by guessing an endpoint.
  const { error } = await admin
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', endpoint)
    .eq('profile_id', ctx.profileId)
  if (error) return { error: error.message }
  return {}
}
