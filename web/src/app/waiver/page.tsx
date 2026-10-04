import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { hasAcceptedWaiver, waiverIsConfigured } from '@/lib/waiver-data'
import { acceptWaiver } from '@/app/actions/waiver'
import { agreementTitle, renderAgreement } from '@/lib/waiver-template'
import { readPolicies } from '@/lib/policies'
import { SubmitButton } from '@/components/ui/form'

export default async function WaiverPage() {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/login')
  // Staff wrote the thing; nobody with no workspace has one to sign.
  if (!ctx.active || ctx.isCoach) redirect('/dashboard')
  if (!waiverIsConfigured(ctx.active)) redirect('/dashboard')

  const version = ctx.active.tenants!.waiver_version
  const supabase = await createClient()
  if (await hasAcceptedWaiver(supabase, ctx.active.tenant_id, ctx.profileId, version)) {
    redirect('/dashboard')
  }

  const business = ctx.active.tenants?.name ?? 'your coach'
  // Rendered here, on read, with the numbers in force today — never the ones that were current
  // when the trainer saved the text. The version this client signs is bumped whenever this
  // rendering changes, so what they agree to is exactly what they are shown.
  const agreement = renderAgreement(ctx.active.tenants!.waiver_text ?? '', {
    businessName: ctx.active.tenants?.name ?? '',
    ...readPolicies(ctx.active.tenants?.policies),
  })

  return (
    <>
      {/* The document's own name, derived from the tenant. "Before you start" described the
          moment rather than the thing being agreed to — and a client who later asks "what
          did I sign?" needs it to have a name. Terrence asked for this wording; deriving it
          rather than hardcoding his keeps it right for the next trainer. */}
      <h1 className="text-2xl font-medium text-fg">{agreementTitle(business)}</h1>
      <p className="mt-2 text-sm text-muted">
        {business} asks every client to read and agree to this before you start. It takes a
        minute.
      </p>

      {/* Scrolls in its own box rather than the page, so the accept button stays reachable
          on a 375px screen no matter how long the trainer's text runs. */}
      <div className="mt-6 max-h-[55dvh] overflow-y-auto rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-fg">
          {agreement}
        </div>
      </div>

      <form action={acceptWaiver} className="mt-6">
        <SubmitButton>I agree</SubmitButton>
      </form>
      <p className="mt-3 text-center text-xs text-subtle">
        We record the date you agreed and the version you saw.
      </p>
    </>
  )
}
