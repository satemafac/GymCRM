import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getExercises } from '@/lib/coaching-data'
import { ExerciseLibrary } from '@/components/library/exercise-library'
import { SeedLibraryButton } from '@/components/library/seed-library-button'
import { categoryOptions } from '@/lib/exercise-categories'
import { TrainingTabs } from '@/components/workouts/training-tabs'


export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; cat?: string; archived?: string }>
}) {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')
  if (!ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const [exercises, { data: queue }] = await Promise.all([
    getExercises(supabase, ctx.active.tenant_id),
    // Only the count: how many exercises have a suggested demo waiting for him (O17).
    supabase.rpc('video_suggestion_queue', { _tenant: ctx.active.tenant_id, _limit: 1 }),
  ])
  const waiting = ((queue as { total?: number } | null)?.total ?? 0) as number
  const sp = await searchParams

  // The categories the trainer organises his programming around (lib/exercise-categories),
  // then any of his own in use, so a tenant that has drifted from the standard ones doesn't
  // lose its own groupings from the filter.
  const categories = categoryOptions(exercises.map((e) => e.category))

  return (
    <>
      <TrainingTabs current="/dashboard/library" />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-medium text-fg">Exercise library</h1>
        {exercises.length > 0 && (
          <Link
            href="/dashboard/library/videos"
            className={
              waiting > 0
                ? 'inline-flex min-h-11 items-center gap-2 rounded-lg border border-brand/40 px-4 text-sm text-fg transition-[transform,border-color] duration-150 hover:border-brand active:scale-[0.98]'
                : 'inline-flex min-h-11 items-center text-sm text-muted transition-colors hover:text-fg'
            }
          >
            {waiting > 0 ? (
              <>
                Suggested videos
                <span className="tabular-nums text-brand">{waiting}</span>
              </>
            ) : (
              'Suggested videos'
            )}
          </Link>
        )}
      </div>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        {exercises.length === 0 ? (
          <div className="py-6 text-center">
            <h2 className="text-lg font-medium text-fg">Start with your own library</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              Load the 128 exercises from your programming — Upper Body, Lower Body,
              Core/Stability, Cardio and Mobility — then add demo videos and your own
              movements on top.
            </p>
            <div className="mt-5 flex justify-center">
              <SeedLibraryButton />
            </div>
          </div>
        ) : (
          <ExerciseLibrary
            exercises={exercises}
            categories={categories}
            initialQuery={sp.q ?? ''}
            initialCategory={sp.cat ?? 'All'}
            initialShowArchived={sp.archived === '1'}
          />
        )}
      </section>
    </>
  )
}
