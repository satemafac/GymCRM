import type { createClient } from '@/lib/supabase/server'

type DB = Awaited<ReturnType<typeof createClient>>

// Reads for client tags — the segments a mass email is addressed to.
//
// Everything here runs through the caller's RLS-scoped client, and the policies are staff-only,
// so a client session simply gets nothing back. That is the intended boundary, not a bug to
// route around: see 20260815000001_client_tags.sql.

export type TagRow = {
  id: string
  name: string
  /** How many clients currently carry it — the size of the segment. */
  clientCount: number
}

/**
 * Every tag in the tenant, alphabetical, with its segment size.
 *
 * The count is what makes the tag list a planning tool rather than a glossary: "Frederick 12"
 * tells the trainer what a mass email would actually reach before they write it.
 */
export async function getTags(db: DB, tenantId: string): Promise<TagRow[]> {
  const [{ data: tags }, { data: assignments }] = await Promise.all([
    db.from('tags').select('id, name').eq('tenant_id', tenantId),
    db.from('client_tags').select('tag_id').eq('tenant_id', tenantId),
  ])

  const counts = new Map<string, number>()
  for (const a of assignments ?? []) {
    const id = a.tag_id as string
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }

  return (tags ?? [])
    .map((t) => ({
      id: t.id as string,
      name: t.name as string,
      clientCount: counts.get(t.id as string) ?? 0,
    }))
    // Alphabetical, case-insensitively — "vienna" must not sort below "Frederick" just
    // because of how it was typed.
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

/** Which tags each client carries, keyed by client id. Drives the chips on the roster. */
export async function getClientTagMap(
  db: DB,
  tenantId: string,
): Promise<Record<string, string[]>> {
  const { data } = await db
    .from('client_tags')
    .select('client_id, tag_id')
    .eq('tenant_id', tenantId)

  const out: Record<string, string[]> = {}
  for (const row of data ?? []) {
    const client = row.client_id as string
    ;(out[client] ??= []).push(row.tag_id as string)
  }
  return out
}
