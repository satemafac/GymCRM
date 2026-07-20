import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getProfile, signAvatar } from '@/lib/profile-data'
import { saveProfile } from '@/app/actions/profile'
import { ProfileForm } from '@/components/profile/profile-form'
import { AvatarUpload } from '@/components/profile/avatar-upload'

// Where a client edits the intake they gave at onboarding. Same form, but it stays put and
// confirms inline rather than redirecting.
export default async function ProfilePage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')
  // Intake is a client concern; a trainer's own details are edited elsewhere.
  if (ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const profile = await getProfile(supabase, ctx.profileId)
  const avatarUrl = await signAvatar(supabase, profile?.avatarPath ?? null)

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Your details</h1>
      <p className="mt-1 text-sm text-muted">
        Keep this current so {ctx.active.tenants?.name ?? 'your coach'} trains you well.
      </p>

      <div className="mt-6">
        <AvatarUpload name={profile?.fullName ?? null} signedUrl={avatarUrl} />
      </div>

      <div className="mt-6">
        <ProfileForm profile={profile} action={saveProfile} submitLabel="Save" />
      </div>
    </>
  )
}
