import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getExercises } from '@/lib/coaching-data'
import { ExerciseLibrary } from '@/components/library/exercise-library'
import { SeedLibraryButton } from '@/components/library/seed-library-button'

// The six the trainer already organises his programming around. New tenants get these as
// the category set; a custom exercise still has to land in one of them, which keeps the
// library browsable instead of turning into a flat list of 300 names.
const DEFAULT_CATEGORIES = ['Upper Body', 'Lower Body', 'Core', 'Cardio', 'Mobility', 'Stability']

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

  // Union of the defaults and whatever categories already exist, so a tenant that has
  // drifted from the defaults doesn't lose its own groupings from the filter.
  const categories = [...new Set([...DEFAULT_CATEGORIES, ...exercises.map((e) => e.category)])]

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Exercise library</h1>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        {exercises.length === 0 ? (
          <div className="py-6 text-center">
            <h2 className="text-lg font-medium text-fg">Start with your own library</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              Load the 128 exercises from your programming — Upper Body, Lower Body, Core,
              Cardio, Mobility and Stability — then add demo videos and your own movements
              on top.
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
