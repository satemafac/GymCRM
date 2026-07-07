import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { AcceptInviteForm } from '@/components/accept-invite-form'

type InviteDetails = {
  tenant_name: string
  email: string
  role: string
  status: string
  expires_at: string
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8">{children}</div>
    </div>
  )
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params

  if (!z.string().uuid().safeParse(token).success) {
    return (
      <Shell>
        <h1 className="text-xl font-medium text-fg">Invalid invitation</h1>
        <p className="mt-2 text-sm text-muted">This invite link isn&apos;t valid.</p>
      </Shell>
    )
  }

  const supabase = await createClient()
  const { data } = await supabase.rpc('invitation_details', { _token: token })
  const invite = (Array.isArray(data) ? data[0] : data) as InviteDetails | undefined

  if (!invite) {
    return (
      <Shell>
        <h1 className="text-xl font-medium text-fg">Invitation not found</h1>
        <p className="mt-2 text-sm text-muted">This invite may have been removed.</p>
      </Shell>
    )
  }

  const expired = new Date(invite.expires_at) < new Date()
  if (invite.status !== 'pending' || expired) {
    return (
      <Shell>
        <h1 className="text-xl font-medium text-fg">Invitation unavailable</h1>
        <p className="mt-2 text-sm text-muted">
          This invitation is {expired ? 'expired' : invite.status}. Ask your trainer to resend it.
        </p>
      </Shell>
    )
  }

  return (
    <Shell>
      <p className="text-sm text-muted">{invite.tenant_name}</p>
      <h1 className="mt-1 text-xl font-medium text-fg">You&apos;re invited</h1>
      <p className="mt-1 text-sm text-muted">Set a password to join as {invite.role}.</p>
      <AcceptInviteForm token={token} email={invite.email} />
    </Shell>
  )
}
