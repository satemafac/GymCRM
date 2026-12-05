import { createClient } from '@/lib/supabase/server'
import { generateSlots, type Slot } from '@/lib/slots'
import type { ClientTypeValue } from '@/lib/client-type'
import type { CalendarItem, CalendarStatus } from '@/lib/calendar'
import type { ShownTo } from '@/lib/package-audience'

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
  /** Set when the session is one week of a weekly series (O5). */
  series_id?: string | null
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
const BOOKING_COLUMNS = 'id, starts_at, ends_at, status, client_note, location_id, client_id, trainer_id, series_id'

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
  /** In the shop. False is hidden: not listed, but a trainer can still send it to one client (O22). */
  is_active: boolean
  credit_validity_days: number | null
  grants_programming: boolean
  /** Who sees it in the shop: null follows its sessions (lib/package-audience.ts). */
  shown_to: ShownTo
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
    .select('id, name, description, kind, session_count, price_cents, currency, interval, is_active, credit_validity_days, grants_programming, shown_to')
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
  assignedLocationId?: string | null,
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

  let locRows = (locsRes.data ?? []) as { id: string; name: string; timezone: string }[]
  // If the client is pinned to a location, only offer that location's slots.
  if (assignedLocationId) locRows = locRows.filter((l) => l.id === assignedLocationId)
  const locations =
    locRows.length > 0
      ? locRows.map((l) => ({ id: l.id as string | null, name: l.name as string | null, timezone: l.timezone }))
      : assignedLocationId
        ? [] // pinned to a location with no active row → no slots
        : [{ id: null, name: null, timezone: 'America/New_York' }]

  const slots = generateSlots({
    locations,
    rules,
    blocks: (blocksRes.data ?? []) as { location_id: string | null; starts_at: string; ends_at: string }[],
    bookings: (bookingsRes.data ?? []) as { starts_at: string; ends_at: string }[],
    nowMs: Date.now(),
    days: 56, // ~8 weeks out, so clients can book well in advance via the calendar
    max: 2500,
  })
  return { slots, configured: true }
}

export type ClientBalance = {
  balance: number
  /** When the whole balance expires; null while they're on an active subscription. */
  expiresAt: string | null
}

export async function getClientBalance(
  db: DB,
  tenantId: string,
  userId: string,
): Promise<ClientBalance> {
  const { data } = await db
    .from('credit_balances')
    .select('balance, expires_at')
    .eq('tenant_id', tenantId)
    .eq('client_id', userId)
    .maybeSingle()
  return {
    balance: data?.balance ?? 0,
    expiresAt: (data?.expires_at as string | null) ?? null,
  }
}

// A client's own bookings, split into upcoming (active + future) and history.
export async function getClientBookings(
  db: DB,
  userId: string,
): Promise<{ upcoming: BookingRow[]; past: BookingRow[] }> {
  const { data } = await db
    .from('bookings')
    .select(BOOKING_COLUMNS)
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
    .select(BOOKING_COLUMNS)
    .eq('tenant_id', tenantId)
    .eq('status', 'requested')
    .order('starts_at', { ascending: true })
  let rows = (data ?? []) as BookingRow[]
  rows = await attachClientNames(db, rows)
  rows = await attachLocationNames(db, rows)
  return rows
}

// Trainer schedule: confirmed sessions from now forward — up to `beforeIso` when given. Today
// passes two weeks: with weekly series (O5) "everything from now on" is a year of rows.
export async function getUpcomingConfirmed(
  db: DB,
  tenantId: string,
  opts: { beforeIso?: string; clientId?: string } = {},
): Promise<BookingRow[]> {
  const nowIso = new Date().toISOString()
  let q = db
    .from('bookings')
    .select(BOOKING_COLUMNS)
    .eq('tenant_id', tenantId)
    .eq('status', 'confirmed')
    .gte('ends_at', nowIso)
  if (opts.beforeIso) q = q.lt('starts_at', opts.beforeIso)
  if (opts.clientId) q = q.eq('client_id', opts.clientId)
  const { data } = await q.order('starts_at', { ascending: true })
  let rows = (data ?? []) as BookingRow[]
  rows = await attachClientNames(db, rows)
  rows = await attachLocationNames(db, rows)
  return rows
}

// The trainer's calendar (O19): one week of the diary — every session that is happening or
// happened (requested, confirmed, completed, no-show; never cancelled or declined) and his time
// off, as calendar items. Where they sit is lib/calendar.ts's job.
export async function getCalendarWeek(db: DB, tenantId: string, fromIso: string, toIso: string): Promise<CalendarItem[]> {
  const [{ data: bookingRows }, { data: blocks }] = await Promise.all([
    db
      .from('bookings')
      .select(BOOKING_COLUMNS)
      .eq('tenant_id', tenantId)
      .in('status', ['requested', 'confirmed', 'completed', 'no_show'])
      .lt('starts_at', toIso)
      .gt('ends_at', fromIso)
      .order('starts_at', { ascending: true }),
    db
      .from('availability_blocks')
      .select('id, starts_at, ends_at, reason')
      .eq('tenant_id', tenantId)
      .lt('starts_at', toIso)
      .gt('ends_at', fromIso),
  ])
  let rows = (bookingRows ?? []) as BookingRow[]
  rows = await attachClientNames(db, rows)
  rows = await attachLocationNames(db, rows)
  return [
    ...rows.map((b) => ({
      kind: 'session' as const,
      id: b.id,
      startsAt: b.starts_at,
      endsAt: b.ends_at,
      status: b.status as CalendarStatus,
      clientId: b.client_id,
      clientName: b.clientName ?? 'Client',
      locationName: b.locationName ?? null,
      weekly: !!b.series_id,
    })),
    ...(blocks ?? []).map((t) => ({
      kind: 'timeoff' as const,
      id: t.id as string,
      startsAt: t.starts_at as string,
      endsAt: t.ends_at as string,
      reason: (t.reason ?? null) as string | null,
    })),
  ]
}

/** How many confirmed sessions start at or after `fromIso` — what Today's window leaves out. */
export async function countConfirmedFrom(db: DB, tenantId: string, fromIso: string): Promise<number> {
  const { count } = await db
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'confirmed')
    .gte('starts_at', fromIso)
  return count ?? 0
}

export type SeriesRow = {
  id: string
  firstOn: string
  startsTime: string
  minutes: number
  ends: 'credits' | 'count' | 'date'
  count: number | null
  untilOn: string | null
  /** The sessions of this series still to come, soonest first. */
  upcoming: { id: string; startsAt: string }[]
}

// A client's weekly series that still have sessions to come (O5). A stopped series, or one
// whose last week has passed, has nothing left to manage, so it is not listed.
export async function getBookingSeries(db: DB, tenantId: string, clientId: string): Promise<SeriesRow[]> {
  const { data: series } = await db
    .from('booking_series')
    .select('id, first_on, starts_time, minutes, ends, count, until_on')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .is('stopped_at', null)
    .order('created_at', { ascending: true })
  const ids = (series ?? []).map((r) => r.id as string)
  if (ids.length === 0) return []
  const { data: rows } = await db
    .from('bookings')
    .select('id, starts_at, series_id')
    .in('series_id', ids)
    .in('status', ACTIVE)
    .gte('starts_at', new Date().toISOString())
    .order('starts_at', { ascending: true })
  return (series ?? [])
    .map((r) => ({
      id: r.id as string,
      firstOn: r.first_on as string,
      startsTime: r.starts_time as string,
      minutes: r.minutes as number,
      ends: r.ends as SeriesRow['ends'],
      count: (r.count as number | null) ?? null,
      untilOn: (r.until_on as string | null) ?? null,
      upcoming: (rows ?? [])
        .filter((b) => b.series_id === r.id)
        .map((b) => ({ id: b.id as string, startsAt: b.starts_at as string })),
    }))
    .filter((r) => r.upcoming.length > 0)
}

export type ClientRow = {
  client_id: string
  name: string | null
  email: string | null
  balance: number
  /** When this client's balance expires; null while they're on an active subscription. */
  expiresAt: string | null
  /** Trainer-owned. Null = undecided, which reads as full programming access. */
  clientType: ClientTypeValue | null
  joinedAt: string
  locationId: string | null
  locationName: string | null
  managedBy: string | null
}

export type ManagedClient = {
  id: string
  name: string
  isSelf: boolean
  /** Theirs, not the guardian's: a parent on sessions can manage a child who trains online (O29). */
  clientType: ClientTypeValue | null
}

// The people this login can act as: themselves plus any dependents they manage,
// limited to active members of this tenant. Drives the client switcher.
export async function getManagedClients(
  db: DB,
  tenantId: string,
  profileId: string,
): Promise<ManagedClient[]> {
  const { data: profs } = await db
    .from('profiles')
    .select('id, full_name, email, client_type')
    .or(`id.eq.${profileId},managed_by.eq.${profileId}`)
  const rows = (profs ?? []) as {
    id: string
    full_name: string | null
    email: string | null
    client_type: ClientTypeValue | null
  }[]
  if (rows.length === 0) return []

  const { data: mem } = await db
    .from('tenant_members')
    .select('user_id')
    .eq('tenant_id', tenantId)
    .eq('status', 'active')
    .in(
      'user_id',
      rows.map((r) => r.id),
    )
  const memberIds = new Set((mem ?? []).map((m) => m.user_id))

  return rows
    .filter((r) => memberIds.has(r.id))
    .map((r) => ({
      id: r.id,
      name: r.id === profileId ? 'Me' : r.full_name || r.email || 'Family member',
      isSelf: r.id === profileId,
      clientType: r.client_type ?? null,
    }))
    .sort((a, b) => (a.isSelf ? -1 : b.isSelf ? 1 : a.name.localeCompare(b.name)))
}

// Every active client of the tenant (the roster) with their credit balance + assigned
// location — includes clients who have 0 credits, unlike getClientCredits.
export async function getClients(db: DB, tenantId: string): Promise<ClientRow[]> {
  const { data: members } = await db
    .from('tenant_members')
    .select('user_id, created_at, location_id')
    .eq('tenant_id', tenantId)
    .eq('role', 'client')
    .eq('status', 'active')
  const rows = (members ?? []) as { user_id: string; created_at: string; location_id: string | null }[]
  const ids = rows.map((m) => m.user_id)
  if (ids.length === 0) return []
  const locIds = [...new Set(rows.map((m) => m.location_id).filter(Boolean))] as string[]

  const [profilesRes, balancesRes, locsRes] = await Promise.all([
    db.from('profiles').select('id, full_name, email, managed_by, client_type').in('id', ids),
    db
      .from('credit_balances')
      .select('client_id, balance, expires_at')
      .eq('tenant_id', tenantId)
      .in('client_id', ids),
    locIds.length
      ? db.from('locations').select('id, name').in('id', locIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ])

  const profileById = new Map(
    (
      (profilesRes.data ?? []) as {
        id: string
        full_name: string | null
        email: string | null
        managed_by: string | null
        client_type: ClientTypeValue | null
      }[]
    ).map((p) => [p.id, p]),
  )
  const balanceByClientId = new Map(
    (
      (balancesRes.data ?? []) as {
        client_id: string
        balance: number
        expires_at: string | null
      }[]
    ).map((b) => [b.client_id, b]),
  )
  const locById = new Map(((locsRes.data ?? []) as { id: string; name: string }[]).map((l) => [l.id, l.name]))

  return rows
    .map((m) => {
      const p = profileById.get(m.user_id)
      return {
        client_id: m.user_id,
        name: p?.full_name ?? null,
        email: p?.email ?? null,
        balance: balanceByClientId.get(m.user_id)?.balance ?? 0,
        expiresAt: balanceByClientId.get(m.user_id)?.expires_at ?? null,
        clientType: p?.client_type ?? null,
        joinedAt: m.created_at,
        locationId: m.location_id ?? null,
        locationName: m.location_id ? locById.get(m.location_id) ?? null : null,
        managedBy: p?.managed_by ?? null,
      }
    })
    .sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''))
}

// The client's own assigned home location for this tenant (null if unassigned).
export async function getAssignedLocationId(
  db: DB,
  tenantId: string,
  userId: string,
): Promise<string | null> {
  const { data } = await db
    .from('tenant_members')
    .select('location_id')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle()
  return (data?.location_id as string | null) ?? null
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

export type NotificationRow = {
  id: string
  type: string
  title: string
  body: string | null
  link: string | null
  readAt: string | null
  createdAt: string
}

// The bell's feed. RLS scopes this to the caller (and any dependents they manage), so
// no explicit recipient filter is needed — asking for someone else's returns nothing.
export async function getNotifications(
  db: DB,
  tenantId: string,
  limit = 20,
): Promise<{ items: NotificationRow[]; unread: number }> {
  const { data } = await db
    .from('notifications')
    .select('id, type, title, body, link, read_at, created_at')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(limit)
  const items = (data ?? []).map((n) => ({
    id: n.id as string,
    type: n.type as string,
    title: n.title as string,
    body: (n.body ?? null) as string | null,
    link: (n.link ?? null) as string | null,
    readAt: (n.read_at ?? null) as string | null,
    createdAt: n.created_at as string,
  }))
  // Count unread across the whole table, not just the page we fetched — deriving it
  // from `items` capped the badge at `limit` and drifted from what "Mark all read" clears.
  const { count } = await db
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .is('read_at', null)
  return { items, unread: count ?? 0 }
}

export type SubscriptionRow = {
  id: string
  clientId: string
  clientName: string | null
  packageName: string | null
  sessionsPerCycle: number
  status: string
  currentPeriodEnd: string | null
  hasBillingProfile: boolean
}

// Subscriptions visible to the caller. RLS returns the caller's own (plus dependents')
// for a client, and every subscription in the tenant for staff — so this one query
// serves both the client's "your plan" card and the trainer's roster.
export async function getSubscriptions(
  db: DB,
  tenantId: string,
  clientIds?: string[],
): Promise<SubscriptionRow[]> {
  let q = db
    .from('subscriptions')
    .select('id, client_id, package_id, sessions_per_cycle, status, current_period_end, stripe_customer_id')
    .eq('tenant_id', tenantId)
    .neq('status', 'canceled')
  if (clientIds && clientIds.length > 0) q = q.in('client_id', clientIds)
  const { data } = await q
  const rows = data ?? []
  if (rows.length === 0) return []

  const [{ data: pkgs }, { data: profs }] = await Promise.all([
    db.from('packages').select('id, name').in('id', rows.map((r) => r.package_id).filter(Boolean)),
    db.from('profiles').select('id, full_name, email').in('id', rows.map((r) => r.client_id)),
  ])
  const pkgById = new Map((pkgs ?? []).map((p) => [p.id, p.name as string]))
  const profById = new Map((profs ?? []).map((p) => [p.id, p]))

  return rows.map((r) => {
    const p = profById.get(r.client_id)
    return {
      id: r.id as string,
      clientId: r.client_id as string,
      clientName: (p?.full_name ?? p?.email ?? null) as string | null,
      packageName: r.package_id ? (pkgById.get(r.package_id) ?? null) : null,
      sessionsPerCycle: (r.sessions_per_cycle ?? 0) as number,
      status: r.status as string,
      currentPeriodEnd: (r.current_period_end ?? null) as string | null,
      hasBillingProfile: !!r.stripe_customer_id,
    }
  })
}
