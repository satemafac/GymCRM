import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { tenantToday } from '@/lib/check-in-data'
import { addDays, formatProgramDate } from '@/lib/program-calendar'
import { sumEntries } from '@/lib/nutrition'
import {
  getFoodLog,
  getNutritionGoal,
  getNutritionGoals,
  getNutritionRoster,
  getNutritionWeek,
  getRecentFoods,
} from '@/lib/nutrition-data'
import { fillWeek, LAPSED_DAYS, logStatus, sortRoster } from '@/lib/nutrition-roster'
import { getClients } from '@/lib/scheduling-data'
import { hasNutritionAccess } from '@/lib/client-type'
import { NutritionRoster } from '@/components/nutrition/nutrition-roster'
import { DaySummary } from '@/components/nutrition/day-summary'
import { AddFood } from '@/components/nutrition/add-food'
import { FoodList } from '@/components/nutrition/food-list'
import { WeekStrip } from '@/components/nutrition/week-strip'

// A client's nutrition (O7): today against the targets their trainer set, what they ate, and
// their week. Tracking only, by his decision on 2026-10-04 — no meal slots, plans or recipes.
// Days go back a month; "today" is the studio's, like every other date in the app.
const BACK_DAYS = 30

export default async function NutritionPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const today = await tenantToday(supabase, tenantId)

  // The trainer's side (O18) is everyone at once; each client's own day is on their page.
  if (ctx.isCoach) return <TrainerNutrition supabase={supabase} tenantId={tenantId} today={today} />
  if (!ctx.hasNutrition) redirect('/dashboard')
  const asked = (await searchParams).day
  const day =
    asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= today && asked >= addDays(today, -BACK_DAYS) ? asked : today
  const yesterday = addDays(day, -1)

  const [goal, entries, before, week, recent] = await Promise.all([
    getNutritionGoal(supabase, tenantId, ctx.profileId),
    getFoodLog(supabase, tenantId, ctx.profileId, day),
    getFoodLog(supabase, tenantId, ctx.profileId, yesterday),
    getNutritionWeek(supabase, tenantId, ctx.profileId, today),
    getRecentFoods(supabase, tenantId, ctx.profileId, today),
  ])
  const isToday = day === today
  const href = (d: string) => (d === today ? '/dashboard/nutrition' : `/dashboard/nutrition?day=${d}`)

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Nutrition</h1>

      <nav aria-label="Day" className="mt-3 flex items-center justify-between gap-2">
        {day > addDays(today, -BACK_DAYS) ? (
          <Link
            href={href(yesterday)}
            aria-label={`Previous day, ${formatProgramDate(yesterday)}`}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg"
          >
            <ChevronLeftIcon className="h-5 w-5" aria-hidden />
          </Link>
        ) : (
          <span className="min-w-11" />
        )}
        <p className="text-sm font-medium text-fg">{isToday ? `Today · ${formatProgramDate(day)}` : formatProgramDate(day)}</p>
        {!isToday ? (
          <Link
            href={href(addDays(day, 1))}
            aria-label={`Next day, ${formatProgramDate(addDays(day, 1))}`}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg"
          >
            <ChevronRightIcon className="h-5 w-5" aria-hidden />
          </Link>
        ) : (
          <span className="min-w-11" />
        )}
      </nav>

      <div className="mt-4 space-y-4">
        <DaySummary target={goal} eaten={sumEntries(entries)} />
        {/* Keyed by day: a day's results belong to that day. Unkeyed, "Logged Oatmeal." from
            yesterday sat on today's card after moving between them. */}
        <FoodList key={`list-${day}`} entries={entries} editable />
        <AddFood
          key={`add-${day}`}
          day={day}
          isToday={isToday}
          recent={recent}
          copyFrom={
            before.length > 0 && entries.length === 0
              ? { day: yesterday, label: isToday ? 'yesterday' : formatProgramDate(yesterday), count: before.length }
              : null
          }
        />
        <WeekStrip week={week} target={goal} selected={day} hrefFor={href} />
      </div>
    </>
  )
}

/**
 * Every client who tracks, whoever needs a nudge first (O18, his email of 2026-11-05: "a
 * nutrition tab for the trainer"). Read only — the log is the client's own — and each row opens
 * that client's Nutrition section, where his targets for them live.
 */
async function TrainerNutrition({
  supabase,
  tenantId,
  today,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>
  tenantId: string
  today: string
}) {
  const [clients, goals, logs] = await Promise.all([
    getClients(supabase, tenantId),
    getNutritionGoals(supabase, tenantId),
    getNutritionRoster(supabase, tenantId, today),
  ])
  const tracking = clients.filter((c) => hasNutritionAccess(c.clientType))
  const inPerson = clients.length - tracking.length
  const rows = sortRoster(
    tracking.map((c) => ({
      clientId: c.client_id,
      name: c.name ?? c.email ?? 'Client',
      goal: goals.get(c.client_id) ?? null,
      lastLoggedOn: logs.get(c.client_id)?.lastLoggedOn ?? null,
      week: logs.get(c.client_id)?.week ?? fillWeek([], today),
    })),
    today,
  )
  const statuses = rows.map((r) => logStatus(r.lastLoggedOn, today))
  const loggedToday = statuses.filter((s) => s.kind === 'logging' && s.daysSince === 0).length
  const lapsed = statuses.filter((s) => s.kind === 'lapsed').length
  const noTargets = rows.filter((r) => !r.goal).length

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Nutrition</h1>

      {rows.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-border bg-card p-4 text-sm text-muted">
          {clients.length === 0
            ? 'No clients yet. Once you have some, their logging shows up here.'
            : 'None of your clients track nutrition. Online and hybrid clients do; in-person clients don’t. Change a client’s type on the Clients screen.'}
        </p>
      ) : (
        <>
          {/* One sentence, so it reads as a sentence: the counts are the reason to open this. */}
          <p className="mt-2 text-sm tabular-nums text-muted">
            {[
              `${loggedToday} of ${rows.length} logged today`,
              lapsed > 0 ? `${lapsed} not for ${LAPSED_DAYS}+ days` : null,
              noTargets > 0 ? `${noTargets} without targets` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="mt-1 text-xs text-subtle">
            {`Whoever needs a nudge comes first: no log for ${LAPSED_DAYS} days or more, then never logged, then fewest days logged this week. Tap a client to see their day or set their targets.`}
          </p>
          <div className="mt-4">
            <NutritionRoster rows={rows} today={today} />
          </div>
        </>
      )}

      {inPerson > 0 && rows.length > 0 && (
        <p className="mt-4 text-xs text-subtle">
          {`${inPerson} in-person ${inPerson === 1 ? 'client isn’t' : 'clients aren’t'} listed — in-person clients don’t track nutrition.`}
        </p>
      )}
    </>
  )
}
