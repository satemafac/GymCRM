import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { signOut } from '@/app/actions/auth'
import { InviteClientForm } from '@/components/invite-client-form'
import { InstallPrompt } from '@/components/install-prompt'

// Minimal role-aware landing for Phase 0 — the real trainer/client shells land in the
// app-shell step. Its job here is to prove the auth + tenant + role chain works.
export default async function DashboardPage() {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/login')

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <div className="rounded-2xl border border-border bg-card p-8">
        {ctx.active ? (
          <>
            <p className="text-sm text-muted">{ctx.active.tenants?.name}</p>
            <h1 className="mt-1 text-2xl font-medium text-fg">
              Welcome{ctx.user.email ? `, ${ctx.user.email}` : ''}
            </h1>
            <p className="mt-2 text-muted">
              You&apos;re signed in as{' '}
              <span className="font-medium text-brand">{ctx.active.role}</span>. The{' '}
              {ctx.isCoach ? 'trainer' : 'client'} workspace is coming next.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-medium text-fg">No workspace yet</h1>
            <p className="mt-2 text-muted">
              You don&apos;t belong to a training workspace. If your trainer invited you, open the
              invite link they sent. Otherwise, ask them to add you.
            </p>
          </>
        )}

        <div className="mt-8 flex items-center gap-3">
          <form action={signOut}>
            <button
              type="submit"
              className="rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              Sign out
            </button>
          </form>
          <InstallPrompt />
        </div>
      </div>

      {ctx.isCoach && ctx.active && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-8">
          <h2 className="text-lg font-medium text-fg">Invite a client</h2>
          <p className="mb-4 mt-1 text-sm text-muted">
            They&apos;ll get a link to join {ctx.active.tenants?.name}.
          </p>
          <InviteClientForm />
        </div>
      )}
    </main>
  )
}
