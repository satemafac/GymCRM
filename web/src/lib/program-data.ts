import type { createClient } from '@/lib/supabase/server'

type DB = Awaited<ReturnType<typeof createClient>>

// Reads for program sales.
//
// getPublicProgram is the only read in this codebase that runs for a visitor with no session
// at all. It leans on RLS rather than filtering in code: `programs_public_select` already
// restricts anon to published rows, so an unpublished slug simply returns nothing — the same
// answer as a slug that never existed, which is what a draft should look like from outside.

export type ProgramRow = {
  id: string
  slug: string
  title: string
  summary: string | null
  description: string | null
  priceCents: number
  currency: string
  isPublished: boolean
  /** How many copies have sold — the number a trainer actually wants to see. */
  salesCount: number
}

export type PublicProgram = {
  id: string
  title: string
  summary: string | null
  description: string | null
  priceCents: number
  currency: string
  tenantId: string
  tenantName: string
}

/** Every program in the tenant, newest first, with its sales count. Staff only (RLS). */
export async function getPrograms(db: DB, tenantId: string): Promise<ProgramRow[]> {
  const [{ data: rows }, { data: sales }] = await Promise.all([
    db
      .from('programs')
      .select('id, slug, title, summary, description, price_cents, currency, is_published, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false }),
    db.from('program_purchases').select('program_id').eq('tenant_id', tenantId),
  ])

  const counts = new Map<string, number>()
  for (const s of sales ?? []) {
    const id = s.program_id as string
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }

  return (rows ?? []).map((r) => ({
    id: r.id as string,
    slug: r.slug as string,
    title: r.title as string,
    summary: (r.summary as string | null) ?? null,
    description: (r.description as string | null) ?? null,
    priceCents: Number(r.price_cents ?? 0),
    currency: (r.currency as string) ?? 'usd',
    isPublished: r.is_published === true,
    salesCount: counts.get(r.id as string) ?? 0,
  }))
}

/**
 * The storefront read: one published program, by tenant slug and program slug.
 *
 * Returns null for an unpublished program, a wrong slug, or a tenant that doesn't exist — all
 * three are the same 404 to a visitor on purpose, so the URL space can't be probed to discover
 * which drafts exist.
 */
export async function getPublicProgram(
  db: DB,
  tenantSlug: string,
  programSlug: string,
): Promise<PublicProgram | null> {
  const { data: tenant } = await db
    .from('tenants')
    .select('id, name')
    .eq('slug', tenantSlug)
    .maybeSingle()
  if (!tenant) return null

  const { data } = await db
    .from('programs')
    .select('id, title, summary, description, price_cents, currency')
    .eq('tenant_id', tenant.id)
    .eq('slug', programSlug)
    .eq('is_published', true)
    .maybeSingle()
  if (!data) return null

  return {
    id: data.id as string,
    title: data.title as string,
    summary: (data.summary as string | null) ?? null,
    description: (data.description as string | null) ?? null,
    priceCents: Number(data.price_cents ?? 0),
    currency: (data.currency as string) ?? 'usd',
    tenantId: tenant.id as string,
    tenantName: tenant.name as string,
  }
}
