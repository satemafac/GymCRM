// Packages sent to one client (O22, 20261107000003) — who may buy what, and what each side sees.
//
// Every read goes through the caller's own client, so RLS decides: a client (or a family member's
// guardian) sees offers made to them, staff see their workspace's.
import type { createClient } from '@/lib/supabase/server'
import type { PackageRow } from '@/lib/scheduling-data'
import { shownToClient } from '@/lib/package-audience'
import type { ClientTypeValue } from '@/lib/client-type'

type Db = Awaited<ReturnType<typeof createClient>>

const PACKAGE_COLUMNS =
  'id, tenant_id, name, description, kind, session_count, price_cents, currency, interval, is_active, credit_validity_days, grants_programming, shown_to'

export type PurchasablePackage = PackageRow & { tenant_id: string }

/**
 * May `targetClientId` buy this package? It must be this workspace's, and either in the shop FOR
 * THEM — shown to their client type (lib/package-audience.ts, his email of 2026-12-02) — or sent to
 * them by an offer that has not been withdrawn: a hidden package, or one meant for another kind of
 * client, is sold one to one. The checkout's gate: whoever is buying, everything is read as them,
 * under RLS.
 */
export async function purchasablePackage(
  db: Db,
  { packageId, tenantId, targetClientId }: { packageId: string; tenantId: string; targetClientId: string },
): Promise<{ pkg: PurchasablePackage } | { error: string }> {
  const { data: pkg } = await db.from('packages').select(PACKAGE_COLUMNS).eq('id', packageId).maybeSingle()
  if (!pkg || pkg.tenant_id !== tenantId) return { error: 'Package not available.' }
  if (pkg.is_active) {
    const { data: who } = await db.from('profiles').select('client_type').eq('id', targetClientId).maybeSingle()
    const clientType = ((who as { client_type: ClientTypeValue | null } | null)?.client_type ?? null)
    if (shownToClient(pkg as PurchasablePackage, clientType)) return { pkg: pkg as PurchasablePackage }
  }
  const { data: offer } = await db
    .from('package_offers')
    .select('id')
    .eq('package_id', packageId)
    .eq('client_id', targetClientId)
    .is('withdrawn_at', null)
    .limit(1)
    .maybeSingle()
  return offer ? { pkg: pkg as PurchasablePackage } : { error: 'Package not available.' }
}

/** Offer ids whose package the client has since bought (paid), so they are no longer waiting. */
async function takenUp(db: Db, offers: { id: string; package_id: string; client_id: string; created_at: string }[]) {
  if (offers.length === 0) return new Set<string>()
  const { data: paid } = await db
    .from('orders')
    .select('client_id, package_id, created_at')
    .in('client_id', [...new Set(offers.map((o) => o.client_id))])
    .in('package_id', [...new Set(offers.map((o) => o.package_id))])
    .eq('status', 'paid')
  const rows = (paid ?? []) as { client_id: string; package_id: string; created_at: string }[]
  return new Set(
    offers
      .filter((o) => rows.some((r) => r.client_id === o.client_id && r.package_id === o.package_id && r.created_at >= o.created_at))
      .map((o) => o.id),
  )
}

/**
 * What the trainer has sent one client and is still waiting on — not withdrawn, not yet bought —
 * newest first, each with its package (hidden from the shop or not).
 */
export async function getOpenOffers(db: Db, tenantId: string, clientId: string): Promise<(PackageRow & { offerId: string })[]> {
  const { data } = await db
    .from('package_offers')
    .select('id, package_id, client_id, created_at')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .is('withdrawn_at', null)
    .order('created_at', { ascending: false })
  const offers = (data ?? []) as { id: string; package_id: string; client_id: string; created_at: string }[]
  if (offers.length === 0) return []
  const [taken, { data: pkgs }] = await Promise.all([
    takenUp(db, offers),
    db.from('packages').select(PACKAGE_COLUMNS).in('id', [...new Set(offers.map((o) => o.package_id))]),
  ])
  const byId = new Map(((pkgs ?? []) as PackageRow[]).map((p) => [p.id, p]))
  const seen = new Set<string>()
  const out: (PackageRow & { offerId: string })[] = []
  for (const o of offers) {
    const p = byId.get(o.package_id)
    // One card per package, however many times it was sent.
    if (!p || taken.has(o.id) || seen.has(p.id)) continue
    seen.add(p.id)
    out.push({ ...p, offerId: o.id })
  }
  return out
}

export type SentOffer = { id: string; packageId: string; clientId: string; clientName: string; sentAt: string }

/**
 * Every offer in the workspace still waiting on its client, for the trainer's package list —
 * worked out in SQL (`waiting_package_offers`), as taken-up offers accumulate forever.
 */
export async function getWaitingOffers(db: Db, tenantId: string): Promise<SentOffer[]> {
  const { data, error } = await db.rpc('waiting_package_offers', { _tenant: tenantId })
  if (error) throw new Error(`waiting_package_offers: ${error.message}`)
  const offers = (data ?? []) as { id: string; package_id: string; client_id: string; created_at: string }[]
  if (offers.length === 0) return []
  const { data: people } = await db.from('profiles').select('id, full_name, email').in('id', [...new Set(offers.map((o) => o.client_id))])
  const nameOf = new Map(((people ?? []) as { id: string; full_name: string | null; email: string | null }[]).map((p) => [p.id, p.full_name || p.email || 'Client']))
  return offers.map((o) => ({ id: o.id, packageId: o.package_id, clientId: o.client_id, clientName: nameOf.get(o.client_id) ?? 'Client', sentAt: o.created_at }))
}

/** The workspace's packages somebody has bought — those can be hidden, never removed. */
export async function getPackagesInUse(db: Db, tenantId: string): Promise<Set<string>> {
  const { data } = await db.rpc('packages_in_use', { _tenant: tenantId })
  return new Set(((data ?? []) as unknown[]).map((r) => (typeof r === 'string' ? r : (r as { packages_in_use: string }).packages_in_use)))
}
