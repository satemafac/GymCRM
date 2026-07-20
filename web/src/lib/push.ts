import 'server-only'
import webpush from 'web-push'
import type { createAdminClient } from '@/lib/supabase/admin'

// Web push, server side. Node-only (web-push uses node:crypto), so this module is imported
// exclusively from server actions / route handlers, never a client component.

type Admin = ReturnType<typeof createAdminClient>

// The public key is also exposed to the client (NEXT_PUBLIC_) so the browser can subscribe;
// the private key stays server-only. Both are set from a single generated VAPID keypair.
const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY
// RFC 8292 wants a contact (mailto:) so a push service can reach the sender; fall back to a
// generic address rather than crashing if it's unset.
const SUBJECT = process.env.VAPID_SUBJECT || 'mailto:support@untapped-potential.app'

let configured: boolean | null = null

// Configure once, lazily. Returns false when keys are absent — push is an enhancement, so a
// deploy without VAPID keys simply doesn't send rather than erroring.
function ensureConfigured(): boolean {
  if (configured !== null) return configured
  if (!PUBLIC_KEY || !PRIVATE_KEY) {
    configured = false
    return false
  }
  webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY)
  configured = true
  return true
}

/** Is push configured on this deploy? Lets callers skip the work entirely when it isn't. */
export function pushEnabled(): boolean {
  return ensureConfigured()
}

// The shape the service worker's `push` handler expects (see sw.ts).
export type PushPayload = {
  title: string
  body?: string | null
  link?: string | null
  // A stable tag collapses repeat notifications about the same thing into one.
  tag?: string | null
}

type Recipient = { recipient_id: string; payload: PushPayload }

// Fan a set of notifications out to their recipients' subscribed devices. Best-effort and
// self-pruning: a 404/410 from the push service means the subscription is dead (permission
// revoked, app uninstalled), so we delete it. Never throws — callers treat push like email,
// a non-critical side channel.
export async function sendPushToRecipients(admin: Admin, items: Recipient[]): Promise<void> {
  if (!ensureConfigured() || items.length === 0) return

  const recipientIds = [...new Set(items.map((i) => i.recipient_id))]
  const { data: subs } = await admin
    .from('push_subscriptions')
    .select('id, profile_id, endpoint, p256dh, auth')
    .in('profile_id', recipientIds)
  if (!subs || subs.length === 0) return

  // recipient -> its notifications (one recipient can be addressed by several rows at once).
  const byRecipient = new Map<string, PushPayload[]>()
  for (const i of items) {
    const list = byRecipient.get(i.recipient_id) ?? []
    list.push(i.payload)
    byRecipient.set(i.recipient_id, list)
  }

  const dead: string[] = []
  await Promise.all(
    subs.flatMap((sub) => {
      const payloads = byRecipient.get(sub.profile_id) ?? []
      return payloads.map(async (payload) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            JSON.stringify(payload),
          )
        } catch (err) {
          const status = (err as { statusCode?: number })?.statusCode
          if (status === 404 || status === 410) dead.push(sub.id)
          // Other errors (timeouts, 5xx) are transient — leave the subscription in place.
        }
      })
    }),
  )

  if (dead.length > 0) {
    await admin.from('push_subscriptions').delete().in('id', [...new Set(dead)])
  }
}
