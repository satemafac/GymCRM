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
  const exercises = await getExercises(supabase, ctx.active.tenant_id)
  const sp = await searchParams

  // The categories the trainer organises his programming around (lib/exercise-categories),
  // then any of his own in use, so a tenant that has drifted from the standard ones doesn't
  // lose its own groupings from the filter.
  const categories = categoryOptions(exercises.map((e) => e.category))

  return (
    <>
      <TrainingTabs current="/dashboard/library" />
      <h1 className="text-2xl font-medium text-fg">Exercise library</h1>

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
