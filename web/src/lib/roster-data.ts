// The roster as a list to pick from — who a trainer can start something with.
//
// Lean on purpose: an id, a name to show and an email to search by. The full roster loader
// (`getClients`, scheduling-data.ts) also pulls credit balances and locations, which a picker
// has no use for. First used by "New message" (O10); Tasks and assigning a programme pick a
// client the same way.

import type { createClient } from '@/lib/supabase/server'
import { hasProgrammingAccess, type ClientTypeValue } from '@/lib/client-type'

type Db = Awaited<ReturnType<typeof createClient>>

export type RosterOption = {
  id: string
  name: string
  email: string | null
  /** A family member whose account a guardian runs. */
  isDependent: boolean
  /** Sees workouts and programming — false only for an in-person client (lib/client-type.ts). */
  canProgram: boolean
}

export async function getRosterOptions(db: Db, tenantId: string): Promise<RosterOption[]> {
  const { data: members } = await db
    .from('tenant_members')
    .select('user_id')
    .eq('tenant_id', tenantId)
    .eq('role', 'client')
    .eq('status', 'active')
  const ids = ((members ?? []) as { user_id: string }[]).map((m) => m.user_id)
  if (ids.length === 0) return []

  const { data: profiles } = await db
    .from('profiles')
    .select('id, full_name, email, managed_by, client_type')
    .in('id', ids)

  return (
    (profiles ?? []) as {
      id: string
      full_name: string | null
      email: string | null
      managed_by: string | null
      client_type: ClientTypeValue | null
    }[]
  )
    .map((p) => ({
      id: p.id,
      name: p.full_name?.trim() || p.email || 'Client',
      email: p.email,
      isDependent: !!p.managed_by,
      canProgram: hasProgrammingAccess(p.client_type),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Whether an option matches what was typed: any word of the query, in order-free fashion, found
 * in the name or the email, ignoring case and accents — "jose" finds "José Álvarez", "alv jo"
 * finds him too. Pure, so `verify:roster-picker` can hold it.
 */
export function matchesRoster(option: Pick<RosterOption, 'name' | 'email'>, query: string): boolean {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  const hay = fold(`${option.name} ${option.email ?? ''}`)
  return fold(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word))
}
