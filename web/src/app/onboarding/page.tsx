import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getProfile } from '@/lib/profile-data'
import { completeOnboarding, skipOnboarding } from '@/app/actions/profile'
import { ProfileForm } from '@/components/profile/profile-form'

export default async function OnboardingPage() {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/login')
  // No workspace yet, a coach, or already onboarded — none of them belong in the flow.
  if (!ctx.active || ctx.isCoach || ctx.onboardedAt) redirect('/dashboard')

  const supabase = await createClient()
  // Name is already on the profile from signup; prefill everything so a returning
  // half-finished client doesn't retype what they gave.
  const profile = await getProfile(supabase, ctx.profileId)
  const firstName = profile?.fullName?.split(' ')[0]

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">
        Welcome{firstName ? `, ${firstName}` : ''}.
      </h1>
      <p className="mt-2 text-sm text-muted">
        A few details so {ctx.active.tenants?.name ?? 'your coach'} can train you well. Only
        your name is required — fill in the rest now or later.
      </p>

      <div className="mt-8">
        <ProfileForm
          profile={profile}
          action={completeOnboarding}
          submitLabel="Save & get started"
          skipAction={skipOnboarding}
        />
      </div>
    </>
  )
}
