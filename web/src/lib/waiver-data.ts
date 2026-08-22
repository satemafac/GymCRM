import type { SupabaseClient } from '@supabase/supabase-js'
import type { Membership } from '@/lib/auth-context'

type Db = SupabaseClient

/** A tenant only has a waiver gate once the trainer has actually written one. */
export function waiverIsConfigured(active: Membership | null): boolean {
  return !!active?.tenants?.waiver_text?.trim()
}

// Has this client agreed to the CURRENT version? Version comparison, not a null check: the
// point of bumping the version on an edit is that amended terms re-prompt. `>=` rather than
// `=` so a client who accepted v3 isn't dragged back through it if the trainer reverts to v2
// — they have already agreed to something later.
export async function hasAcceptedWaiver(
  db: Db,
  tenantId: string,
  clientId: string,
  version: number,
): Promise<boolean> {
  const { data } = await db
    .from('waiver_acceptances')
    .select('waiver_version')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .gte('waiver_version', version)
    .limit(1)
  return (data?.length ?? 0) > 0
}

// How many of the roster have agreed to the version currently in force. Shown to the trainer
// so an edit's blast radius is visible: bump the text and this drops to zero on purpose.
export async function getWaiverAcceptanceCount(
  db: Db,
  tenantId: string,
  version: number,
): Promise<number> {
  const { count } = await db
    .from('waiver_acceptances')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .gte('waiver_version', version)
  return count ?? 0
}

export async function getActiveClientCount(db: Db, tenantId: string): Promise<number> {
  const { count } = await db
    .from('tenant_members')
    .select('user_id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('role', 'client')
    .eq('status', 'active')
  return count ?? 0
}
