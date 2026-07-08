import { NextResponse } from 'next/server'
import { verifyFeedToken, buildICS, type ICSEvent } from '@/lib/ical'
import { createAdminClient } from '@/lib/supabase/admin'

// Per-trainer iCal feed. The signed token authorizes read of that trainer's confirmed
// sessions without a login, so it can be subscribed in Google Calendar (Acuity-style).
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const userId = verifyFeedToken(token)
  if (!userId) return new NextResponse('Not found', { status: 404 })

  const admin = createAdminClient()

  const { data: memberships } = await admin
    .from('tenant_members')
    .select('tenant_id, role')
    .eq('user_id', userId)
    .eq('status', 'active')
    .in('role', ['owner', 'trainer', 'admin'])
  const tenantIds = (memberships ?? []).map((m) => m.tenant_id)

  const ical = (events: ICSEvent[]) =>
    new NextResponse(buildICS('Untapped Potential — Sessions', events, new Date().toISOString()), {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="sessions.ics"',
        'Cache-Control': 'no-cache',
      },
    })

  if (tenantIds.length === 0) return ical([])

  const since = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const { data: bookings } = await admin
    .from('bookings')
    .select('id, starts_at, ends_at, client_id, location_id')
    .in('tenant_id', tenantIds)
    .eq('status', 'confirmed')
    .gte('ends_at', since)
    .order('starts_at', { ascending: true })
  const rows = bookings ?? []

  // Resolve client + location names for the event titles.
  const clientIds = [...new Set(rows.map((b) => b.client_id))]
  const locationIds = [...new Set(rows.map((b) => b.location_id).filter(Boolean))] as string[]
  const [{ data: profs }, { data: locs }] = await Promise.all([
    clientIds.length
      ? admin.from('profiles').select('id, full_name, email').in('id', clientIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null; email: string | null }[] }),
    locationIds.length
      ? admin.from('locations').select('id, name').in('id', locationIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ])
  const nameById = new Map((profs ?? []).map((p) => [p.id, p.full_name || p.email || 'Client']))
  const locById = new Map((locs ?? []).map((l) => [l.id, l.name]))

  const events: ICSEvent[] = rows.map((b) => ({
    uid: `${b.id}@untapped-potential`,
    start: b.starts_at,
    end: b.ends_at,
    summary: `Session — ${nameById.get(b.client_id) ?? 'Client'}`,
    location: b.location_id ? locById.get(b.location_id) ?? null : null,
  }))

  return ical(events)
}
