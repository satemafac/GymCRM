// The body of "Send to a client" (O22) — kept out of the 'use server' file so verify:packages can
// drive it as the real trainer, with the client reading their own bell.
//
// The offer is written as the trainer, so RLS (staff only) and the roster check
// (package_offers_check) decide; the notice goes out after, through notifyPackageOffer.
import type { createClient } from '@/lib/supabase/server'
import { notifyPackageOffer } from '@/lib/notifications'

type Db = Awaited<ReturnType<typeof createClient>>

export async function sendOfferAndNotify(
  db: Db,
  { tenantId, packageId, clientId }: { tenantId: string; packageId: string; clientId: string },
): Promise<{ ok?: string; error?: string }> {
  const { error } = await db.from('package_offers').insert({ tenant_id: tenantId, package_id: packageId, client_id: clientId })
  if (error) {
    if (/roster/i.test(error.message)) return { error: 'That client isn’t on your roster.' }
    if (/workspace/i.test(error.message)) return { error: 'That package isn’t one of yours.' }
    return { error: 'Could not send it. Try again.' }
  }
  // The offer stands either way — it is on their screen. Only the telling can fail, so say so.
  const notice = await notifyPackageOffer({ tenantId, clientId, packageId })
  if (notice.error) return { ok: 'Sent — it’s waiting on their screen, but the notice to them failed. Let them know yourself.' }
  return { ok: 'Sent. It’s waiting on their screen, and they’ve been told.' }
}
