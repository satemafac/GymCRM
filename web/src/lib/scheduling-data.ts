import { createClient } from '@/lib/supabase/server'
import { generateSlots, type Slot } from '@/lib/slots'

type DB = Awaited<ReturnType<typeof createClient>>

export type BookingRow = {
  id: string
  starts_at: string
  ends_at: string
  status: string
  client_note: string | null
  location_id: string | null
  client_id: string
  trainer_id: string | null
  clientName?: string | null
  locationName?: string | null
}

export type ClientCredit = {
  client_id: string
  balance: number
  name: string | null
  email: string | null
}

const ACTIVE = ['requested', 'confirmed']

// Resolve display names for a set of client ids in one query (RLS lets staff and
// tenant-mates read these profiles). Avoids fragile PostgREST FK-hint embeds.
async function attachClientNames(db: DB, rows: BookingRow[]): Promise<BookingRow[]> {
  const ids = [...new Set(rows.map((r) => r.client_id))]
  if (ids.length === 0) return rows
  const { data } = await db.from('profiles').select('id, full_name, email').in('id', ids)
  const byId = new Map((data ?? []).map((p) => [p.id, p.full_name || p.email]))
  return rows.map((r) => ({ ...r, clientName: byId.get(r.client_id) ?? null }))
}

async function attachLocationNames(db: DB, rows: BookingRow[]): Promise<BookingRow[]> {
  const ids = [...new Set(rows.map((r) => r.location_id).filter(Boolean))] as string[]
  if (ids.length === 0) return rows
  const { data } = await db.from('locations').select('id, name').in('id', ids)
  const byId = new Map((data ?? []).map((l) => [l.id, l.name]))
  return rows.map((r) => ({ ...r, locationName: r.location_id ? byId.get(r.location_id) ?? null : null }))
}

export type LocationRow = {
  id: string
  name: string
  slug: string
  timezone: string
  address: string | null
  is_active: boolean
}

export type AvailabilityRuleRow = {
  id: string
  location_id: string | null
  weekday: number
  start_time: string
  end_time: string
  slot_minutes: number
  locationName?: string | null
}

export type PackageRow = {
  id: string
  name: string
  description: string | null
  kind: string
  session_count: number
  price_cents: number
  currency: string
  interval: string | null
  is_active: boolean
}

export async function getLocations(db: DB, tenantId: string): Promise<LocationRow[]> {
  const { data } = await db
    .from('locations')
    .select('id, name, slug, timezone, address, is_active')
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true })
  return (data ?? []) as LocationRow[]
}

export async function getAvailabilityRules(db: DB, tenantId: string): Promise<AvailabilityRuleRow[]> {
  const { data } = await db
    .from('availability_rules')
    .select('id, location_id, weekday, start_time, end_time, slot_minutes')
    .eq('tenant_id', tenantId)
    .order('weekday', { ascending: true })
    .order('start_time', { ascending: true })
  const rows = (data ?? []) as AvailabilityRuleRow[]
  const ids = [...new Set(rows.map((r) => r.location_id).filter(Boolean))] as string[]
  if (ids.length === 0) return rows
  const { data: locs } = await db.from('locations').select('id, name').in('id', ids)
  const byId = new Map((locs ?? []).map((l) => [l.id, l.name]))
  return rows.map((r) => ({ ...r, locationName: r.location_id ? byId.get(r.location_id) ?? null : null }))
}

export async function getPackages(db: DB, tenantId: string): Promise<PackageRow[]> {
  const { data } = await db
    .from('packages')
    .select('id, name, description, kind, session_count, price_cents, currency, interval, is_active')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: true })
  return (data ?? []) as PackageRow[]
}

// Bookable slots for a client over the next two weeks, derived from availability
// rules minus block-outs minus already-taken (active) bookings. `configured` is
// false when the trainer hasn't set any availability yet (UI falls back to free-form).
export async function getBookableSlots(
  db: DB,
  tenantId: string,
): Promise<{ slots: Slot[]; configured: boolean }> {
  const nowIso = new Date().toISOString()
  const [locsRes, rulesRes, blocksRes, bookingsRes] = await Promise.all([
    db.from('locations').select('id, name, timezone').eq('tenant_id', tenantId).eq('is_active', true),
    db
      .from('availability_rules')
      .select('location_id, weekday, start_time, end_time, slot_minutes')
      .eq('tenant_id', tenantId)
      .eq('is_active', true),
    db
      .from('availability_blocks')
      .select('location_id, starts_at, ends_at')
      .eq('tenant_id', tenantId)
      .gte('ends_at', nowIso),
    db
      .from('bookings')
      .select('starts_at, ends_at')
      .eq('tenant_id', tenantId)
      .in('status', ['requested', 'confirmed'])
      .gte('ends_at', nowIso),
  ])

  const rules = (rulesRes.data ?? []) as {
    location_id: string | null
    weekday: number
    start_time: string
    end_time: string
    slot_minutes: number
  }[]
  if (rules.length === 0) return { slots: [], configured: false }

  const locRows = (locsRes.data ?? []) as { id: string; name: string; timezone: string }[]
  const locations =
    locRows.length > 0
      ? locRows.map((l) => ({ id: l.id as string | null, name: l.name as string | null, timezone: l.timezone }))
      : [{ id: null, name: null, timezone: 'America/New_York' }]

  const slots = generateSlots({
    locations,
    rules,
    blocks: (blocksRes.data ?? []) as { location_id: string | null; starts_at: string; ends_at: string }[],
    bookings: (bookingsRes.data ?? []) as { starts_at: string; ends_at: string }[],
    nowMs: Date.now(),
    days: 14,
  })
  return { slots, configured: true }
}

export async function getClientBalance(db: DB, tenantId: string, userId: string): Promise<number> {
  const { data } = await db
    .from('credit_balances')
    .select('balance')
    .eq('tenant_id', tenantId)
    .eq('client_id', userId)
    .maybeSingle()
  return data?.balance ?? 0
}

// A client's own bookings, split into upcoming (active + future) and history.
export async function getClientBookings(
  db: DB,
  userId: string,
): Promise<{ upcoming: BookingRow[]; past: BookingRow[] }> {
  const { data } = await db
    .from('bookings')
    .select('id, starts_at, ends_at, status, client_note, location_id, client_id, trainer_id')
    .eq('client_id', userId)
    .order('starts_at', { ascending: true })
  let rows = (data ?? []) as BookingRow[]
  rows = await attachLocationNames(db, rows)
  const now = Date.now()
  const upcoming = rows.filter((r) => ACTIVE.includes(r.status) && new Date(r.ends_at).getTime() >= now)
  const past = rows
    .filter((r) => !upcoming.includes(r))
    .sort((a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime())
  return { upcoming, past }
}

// Trainer inbox: pending requests awaiting approval.
export async function getPendingRequests(db: DB, tenantId: string): Promise<BookingRow[]> {
  const { data } = await db
    .from('bookings')
    .select('id, starts_at, ends_at, status, client_note, location_id, client_id, trainer_id')
    .eq('tenant_id', tenantId)
    .eq('status', 'requested')
    .order('starts_at', { ascending: true })
  let rows = (data ?? []) as BookingRow[]
  rows = await attachClientNames(db, rows)
  rows = await attachLocationNames(db, rows)
  return rows
}

// Trainer schedule: confirmed sessions from now forward.
export async function getUpcomingConfirmed(db: DB, tenantId: string): Promise<BookingRow[]> {
  const nowIso = new Date().toISOString()
  const { data } = await db
    .from('bookings')
    .select('id, starts_at, ends_at, status, client_note, location_id, client_id, trainer_id')
    .eq('tenant_id', tenantId)
    .eq('status', 'confirmed')
    .gte('ends_at', nowIso)
    .order('starts_at', { ascending: true })
  let rows = (data ?? []) as BookingRow[]
  rows = await attachClientNames(db, rows)
  rows = await attachLocationNames(db, rows)
  return rows
}

// Every client's credit balance in the tenant (for the trainer credits panel).
export async function getClientCredits(db: DB, tenantId: string): Promise<ClientCredit[]> {
  const { data } = await db
    .from('credit_balances')
    .select('client_id, balance')
    .eq('tenant_id', tenantId)
  const rows = (data ?? []) as { client_id: string; balance: number }[]
  const ids = rows.map((r) => r.client_id)
  if (ids.length === 0) return []
  const { data: profs } = await db.from('profiles').select('id, full_name, email').in('id', ids)
  const byId = new Map((profs ?? []).map((p) => [p.id, p]))
  return rows
    .map((r) => ({
      client_id: r.client_id,
      balance: r.balance,
      name: byId.get(r.client_id)?.full_name ?? null,
      email: byId.get(r.client_id)?.email ?? null,
    }))
    .sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''))
}
