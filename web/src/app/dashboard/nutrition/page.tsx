import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { tenantToday } from '@/lib/check-in-data'
import { addDays, formatProgramDate } from '@/lib/program-calendar'
import { sumEntries } from '@/lib/nutrition'
import { getFoodLog, getNutritionGoal, getNutritionWeek, getRecentFoods } from '@/lib/nutrition-data'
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
  // The trainer reads each client's nutrition on their page; this screen is the client's own.
  if (ctx.isCoach) redirect('/dashboard/clients')
  if (!ctx.hasNutrition) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const today = await tenantToday(supabase, tenantId)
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
