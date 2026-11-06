import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ChevronLeftIcon, ChevronRightIcon, Cog6ToothIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getCalendarWeek, getClients, getLocations } from '@/lib/scheduling-data'
import { addDays, hourBounds, placeWeek, studioParts, weekDays, weekRange, weekStartOf, weekText } from '@/lib/calendar'
import { ScheduleCalendar } from '@/components/schedule/schedule-calendar'

// The trainer's calendar (O19, his email of 2026-11-05: "a calendar view showing scheduled client
// sessions, rather than just availability"). Schedule used to open on setup — locations,
// availability, packages — and his sessions were lists on Today and each client's page. This is
// the week as a calendar; setup is one tap away, top right.
//
// `?date=` picks the week that contains it. Every position is worked out here, on the studio's
// clock (lib/calendar.ts): production runs in UTC, and the browser only draws what it is given.
export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/login')
  if (!ctx.active || !ctx.isCoach) redirect('/dashboard')

  const now = studioParts(new Date().toISOString())
  const { date } = await searchParams
  const monday = weekStartOf(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : now.day)
  const days = weekDays(monday)
  const { fromIso, toIso } = weekRange(monday)

  const supabase = await createClient()
  const t = ctx.active.tenant_id
  const [items, clients, locations] = await Promise.all([
    getCalendarWeek(supabase, t, fromIso, toIso),
    getClients(supabase, t),
    getLocations(supabase, t),
  ])
  const placed = placeWeek(items, days)
  const { startHour, endHour } = hourBounds(placed)
  const isThisWeek = days.includes(now.day)

  const navLink =
    'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border px-3 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg'

  return (
    // The layout supplies the width and padding, as on every dashboard page; the grid needs all of it.
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-fg">Schedule</h1>
        <Link href="/dashboard/scheduling" className={navLink}>
          <Cog6ToothIcon className="mr-1.5 h-4 w-4" aria-hidden />
          Availability &amp; packages
        </Link>
      </header>

      <nav aria-label="Week" className="flex flex-wrap items-center gap-2">
        <Link href={`/dashboard/schedule?date=${addDays(monday, -7)}`} className={navLink} aria-label="Previous week">
          <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        </Link>
        <Link href={`/dashboard/schedule?date=${addDays(monday, 7)}`} className={navLink} aria-label="Next week">
          <ChevronRightIcon className="h-4 w-4" aria-hidden />
        </Link>
        {!isThisWeek && (
          <Link href="/dashboard/schedule" className={navLink}>
            This week
          </Link>
        )}
        <p className="ml-1 text-base font-medium tabular-nums text-fg" aria-live="polite">
          {weekText(monday)}
        </p>
      </nav>

      <ScheduleCalendar
        days={days.map((day) => ({ day, isToday: day === now.day, isPast: day < now.day }))}
        placed={placed}
        startHour={startHour}
        endHour={endHour}
        now={now}
        clients={clients.map((c) => ({ id: c.client_id, name: c.name ?? c.email ?? 'Client', balance: c.balance }))}
        locations={locations.filter((l) => l.is_active).map((l) => ({ id: l.id, name: l.name }))}
      />
    </>
  )
}
