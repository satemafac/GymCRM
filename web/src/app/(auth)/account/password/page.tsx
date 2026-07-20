import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { UpdatePasswordForm } from '@/components/update-password-form'

// The far end of the password-reset flow — the screen that was missing.
//
// resetPasswordForEmail sends a link to /auth/callback?next=/account/password. The callback
// verifies the recovery token, establishes a session, and forwards here. Under the (auth)
// route group so it wears the same centred card as login; the URL stays /account/password.
export default async function AccountPasswordPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Middleware already guards /account, so this only fires if the recovery session expired
  // between the callback and this render. Sending them back to request a fresh link is
  // clearer than a form that can only fail.
  if (!user) redirect('/forgot-password')

  return (
    <div className="rounded-2xl border border-border bg-card p-8">
      <h1 className="text-xl font-medium text-fg">Set a new password</h1>
      <p className="mt-1 text-sm text-muted">Choose a password you&apos;ll remember.</p>

      <UpdatePasswordForm />

      <p className="mt-4 text-sm">
        <Link href="/dashboard" className="text-muted hover:text-fg">
          Cancel
        </Link>
      </p>
    </div>
  )
}
