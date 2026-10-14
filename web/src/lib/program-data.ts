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
  /** Workout template ids this programme hands over on purchase. */
  templateIds: string[]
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
  /** 'calendar': weeks × days, dated from the day they buy. 'fixed': an ordered list. */
  kind: 'fixed' | 'calendar'
  weeks: number
  workoutCount: number
  /** What a buyer gets, as a checklist (O8). */
  benefits: string[]
}

/** Every program in the tenant, newest first, with its sales count. Staff only (RLS). */
export async function getPrograms(db: DB, tenantId: string): Promise<ProgramRow[]> {
  const [{ data: rows }, { data: sales }, { data: contents }] = await Promise.all([
    db
      .from('programs')
      .select('id, slug, title, summary, description, price_cents, currency, is_published, created_at')
      .eq('tenant_id', tenantId)
      // The products sold before calendar programs (an ordered list of workouts). A calendar
      // program is built and assigned in Workouts → Programs; selling one is the next step.
      .eq('kind', 'fixed')
      .order('created_at', { ascending: false }),
    db.from('program_purchases').select('program_id').eq('tenant_id', tenantId),
    db.from('program_templates').select('program_id, template_id').eq('tenant_id', tenantId),
  ])

  const templatesOf = new Map<string, string[]>()
  for (const c of contents ?? []) {
    const id = c.program_id as string
    ;(templatesOf.get(id) ?? templatesOf.set(id, []).get(id)!).push(c.template_id as string)
  }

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
    templateIds: templatesOf.get(r.id as string) ?? [],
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
  // Via RPC, not a table read. `tenants` is not readable by anon (its row carries branding and
  // policies), so resolving the tenant slug in the client would 404 every storefront. The
  // function returns only the fields this page renders — see 20260816000003.
  const { data } = await db.rpc('public_program', {
    _tenant_slug: tenantSlug,
    _program_slug: programSlug,
  })

  const row = Array.isArray(data) ? data[0] : null
  if (!row) return null

  return {
    id: row.id as string,
    title: row.title as string,
    summary: (row.summary as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    priceCents: Number(row.price_cents ?? 0),
    currency: (row.currency as string) ?? 'usd',
    tenantId: row.tenant_id as string,
    tenantName: row.tenant_name as string,
    kind: row.kind === 'calendar' ? 'calendar' : 'fixed',
    weeks: Number(row.weeks ?? 1),
    workoutCount: Number(row.workout_count ?? 0),
    benefits: Array.isArray(row.benefits) ? (row.benefits as string[]) : [],
  }
}

export type SaleRow = {
  id: string
  programTitle: string
  buyerEmail: string
  amountCents: number
  currency: string
  createdAt: string
  /** True once an account is attached and the welcome mail has gone out. */
  provisioned: boolean
  /** Only sales whose account this system created may be revoked. */
  createdAccount: boolean
}

/**
 * Recent program sales, newest first. Staff only (RLS).
 *
 * Exists so a mistyped checkout email is FIXABLE. Without a list of who was sold what and
 * where it was sent, a typo is invisible: the real buyer just never appears and nobody knows
 * why.
 */
export async function getRecentSales(db: DB, tenantId: string, limit = 10): Promise<SaleRow[]> {
  const { data } = await db
    .from('program_purchases')
    .select('id, buyer_email, amount_cents, currency, created_at, provisioned_at, created_account, programs(title)')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(limit)

  return (data ?? []).map((r) => ({
    id: r.id as string,
    programTitle:
      (r as unknown as { programs?: { title?: string } }).programs?.title ?? 'Program',
    buyerEmail: r.buyer_email as string,
    amountCents: Number(r.amount_cents ?? 0),
    currency: (r.currency as string) ?? 'usd',
    createdAt: r.created_at as string,
    provisioned: r.provisioned_at !== null,
    createdAccount: r.created_account === true,
  }))
}

export type ProgramWorkout = {
  id: string
  title: string
  status: string
  /** Dated for a calendar program; null for one worked through at the buyer's own pace. */
  scheduledOn: string | null
}

export type PurchasedProgram = {
  purchaseId: string
  programId: string | null
  title: string
  summary: string | null
  description: string | null
  purchasedAt: string
  /** The workouts this purchase handed over, in the order they were assigned (or dated). */
  workouts: ProgramWorkout[]
  /** Set for a calendar program (O8): when the buyer started, and how many weeks it runs. */
  calendar: { startOn: string; weeks: number } | null
}

/**
 * Programmes this client has bought — their library.
 *
 * Reads as the CLIENT, through `program_purchases_own_select` and `programs_purchased_select`
 * (20260816000005). The second policy is deliberately not gated on `is_published`: buying a
 * programme is a permanent claim on reading it, and retiring a product must not take it away
 * from the people who paid.
 */
export async function getPurchasedPrograms(db: DB, clientId: string): Promise<PurchasedProgram[]> {
  const [{ data }, { data: assignments }, { data: enrolments }] = await Promise.all([
    db
      .from('program_purchases')
      .select('id, program_id, created_at, programs(title, summary, description)')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false }),
    // The workouts those purchases produced. Scoped to this client by the same RLS that
    // guards every other assignment read.
    db
      .from('workout_assignments')
      .select('id, title, status, program_id, client_program_id, scheduled_on, created_at')
      .eq('client_id', clientId)
      .not('program_id', 'is', null)
      .order('scheduled_on', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true }),
    // A calendar program bought is an enrolment carrying its purchase (20261012000001).
    db
      .from('client_programs')
      .select('id, purchase_id, start_on, weeks')
      .eq('client_id', clientId)
      .not('purchase_id', 'is', null),
  ])

  const enrolmentOf = new Map(
    (enrolments ?? []).map((e) => [
      e.purchase_id as string,
      { id: e.id as string, startOn: e.start_on as string, weeks: e.weeks as number },
    ]),
  )
  // Grouped by enrolment for a calendar program (buying the same one twice is two runs at it),
  // by program for the ones sold before.
  const workoutsOf = new Map<string, ProgramWorkout[]>()
  for (const a of assignments ?? []) {
    const key = (a.client_program_id as string | null) ?? (a.program_id as string)
    const list = workoutsOf.get(key) ?? []
    list.push({
      id: a.id as string,
      title: a.title as string,
      status: a.status as string,
      scheduledOn: (a.scheduled_on as string | null) ?? null,
    })
    workoutsOf.set(key, list)
  }

  return (data ?? [])
    .map((r) => {
      const p = (r as unknown as {
        programs?: { title?: string; summary?: string | null; description?: string | null }
      }).programs
      if (!p?.title) return null
      const programId = (r.program_id as string | null) ?? null
      const enrolment = enrolmentOf.get(r.id as string)
      return {
        purchaseId: r.id as string,
        programId,
        title: p.title,
        summary: p.summary ?? null,
        description: p.description ?? null,
        purchasedAt: r.created_at as string,
        workouts: enrolment
          ? (workoutsOf.get(enrolment.id) ?? [])
          : programId
            ? (workoutsOf.get(programId) ?? [])
            : [],
        calendar: enrolment ? { startOn: enrolment.startOn, weeks: enrolment.weeks } : null,
      }
    })
    .filter((p): p is PurchasedProgram => p !== null)
}
