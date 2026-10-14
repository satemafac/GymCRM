import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronRightIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { tenantToday } from '@/lib/check-in-data'
import { getCalendarPrograms } from '@/lib/program-calendar-data'
import { TrainingTabs } from '@/components/workouts/training-tabs'
import { NewProgram } from '@/components/programs/calendar/new-program'

/**
 * Programs (O4) — workouts arranged across weeks and days, put on a client from a start date.
 *
 * Terrence, 2026-10-04: he wanted a client to see a program, not loose workouts — HubFit's
 * Calendar program, a 3-month beginner plan on days 1, 2, 4 and 5 of every week. Build it once
 * here, then put clients on it; each client gets their own dated copy (20261012000001).
 */
export default async function ProgramsPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const today = await tenantToday(supabase, tenantId)
  const programs = await getCalendarPrograms(supabase, tenantId, today)

  return (
    <>
      <TrainingTabs current="/dashboard/programs" />

      <div>
        <h1 className="text-2xl font-medium text-fg">Programs</h1>
        <p className="mt-1 text-sm text-muted">
          Plan weeks of workouts once, then put clients on it from a start date. Each client gets
          their own copy, so you can adjust one person&rsquo;s week without touching anyone else&rsquo;s.
        </p>
      </div>

      <NewProgram />

      {programs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
          No programs yet. Create one, put your workouts on its days, then repeat a week to build
          out the rest.
        </p>
      ) : (
        <ul className="space-y-3">
          {programs.map((p) => (
            <li key={p.id}>
              <Link
                href={`/dashboard/programs/${p.id}`}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-[transform,border-color] duration-150 ease-out hover:border-border-strong active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-fg">{p.title}</span>
                  <span className="block text-xs tabular-nums text-muted">
                    {`${p.weeks} ${p.weeks === 1 ? 'week' : 'weeks'} · ${p.workoutCount} ${p.workoutCount === 1 ? 'workout' : 'workouts'}`}
                    {p.activeClients > 0 &&
                      ` · ${p.activeClients} ${p.activeClients === 1 ? 'client' : 'clients'} on it`}
                  </span>
                </span>
                <ChevronRightIcon className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
