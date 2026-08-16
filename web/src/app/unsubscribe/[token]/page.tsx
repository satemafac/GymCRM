import { createAdminClient } from '@/lib/supabase/admin'

// The unsubscribe link from a mass email.
//
// PUBLIC AND UNAUTHENTICATED, on purpose. Someone opting out is reading their email on a
// phone; requiring them to remember a password first would make the opt-out theoretical. The
// 64-character token IS the credential — it proves possession of the email we sent, which is
// exactly the claim being made ("I am the person this was addressed to").
//
// Written with the service role because `email_recipients` has no write policy for anyone.
// That is deliberate: it means a trainer cannot undo this from inside the app.

export const dynamic = 'force-dynamic'

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-border bg-card p-6">
        <h1 className="text-xl font-medium text-fg">{title}</h1>
        <div className="mt-2 text-sm text-muted">{children}</div>
      </div>
    </main>
  )
}

export default async function UnsubscribePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params

  // Cheap shape check before touching the database. The token is 64 hex characters; anything
  // else is a mistyped or truncated link, not a real recipient.
  if (!/^[0-9a-f]{64}$/.test(token)) {
    return (
      <Shell title="That link doesn't look right">
        It may have been cut short by your email app. Try tapping it again from the original
        message, or reply to your trainer and ask them to take you off the list.
      </Shell>
    )
  }

  const admin = createAdminClient()
  const { data: existing } = await admin
    .from('email_recipients')
    .select('tenant_id, opted_out_at, tenants(name)')
    .eq('token', token)
    .maybeSingle()

  if (!existing) {
    return (
      <Shell title="That link doesn't look right">
        We couldn&rsquo;t find this subscription. It may already have been removed.
      </Shell>
    )
  }

  const studio = (existing as unknown as { tenants?: { name?: string } }).tenants?.name ?? 'your trainer'

  // Idempotent: following the link twice is the same as following it once, and must never
  // read as an error to someone who is simply making sure it worked.
  if (!existing.opted_out_at) {
    await admin
      .from('email_recipients')
      .update({ opted_out_at: new Date().toISOString() })
      .eq('token', token)
  }

  return (
    <Shell title="You're unsubscribed">
      <p>
        You won&rsquo;t get group emails from <strong className="text-fg">{studio}</strong> any
        more.
      </p>
      <p className="mt-3">
        You&rsquo;ll still get messages about your own sessions — bookings, reminders and
        replies from your trainer — because those aren&rsquo;t marketing.
      </p>
      <p className="mt-3 text-subtle">
        Changed your mind? Ask your trainer to add you back.
      </p>
    </Shell>
  )
}
