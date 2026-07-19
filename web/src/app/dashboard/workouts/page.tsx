import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BoltIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { ComingSoon } from '@/components/ui/coming-soon'

export default async function WorkoutsPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Workouts</h1>

      {ctx.isCoach ? (
        <ComingSoon
          icon={<BoltIcon className="h-6 w-6" />}
          title="Build and assign programs"
          description="Pick exercises from your library, prescribe sets, reps and weight, pair them into A1/A2 supersets, and assign the workout to a client for a date."
          meanwhile={
            <>
              Your{' '}
              <Link href="/dashboard/library" className="text-accent hover:opacity-80">
                exercise library
              </Link>{' '}
              is ready — adding demo videos now means they&apos;re there the moment programs
              go live.
            </>
          }
        />
      ) : (
        <ComingSoon
          icon={<BoltIcon className="h-6 w-6" />}
          title="Your training programs"
          description="Your workouts will appear here with the sets, reps and weights your trainer prescribed — and you'll log what you actually lifted, even with no signal in the gym."
          meanwhile={<>Until then, your trainer will share programs the way they do today.</>}
        />
      )}
    </>
  )
}
