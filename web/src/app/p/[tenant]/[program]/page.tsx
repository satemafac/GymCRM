import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { getPublicProgram } from '@/lib/program-data'
import { BuyButton } from '@/components/programs/buy-button'

// The storefront. Public, unauthenticated, and the only page in the app a stranger is meant to
// land on cold — this is the TikTok link.
//
// An unpublished program, a wrong slug and a tenant that doesn't exist all render the SAME
// 404, so the URL space can't be probed to work out which drafts exist.

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string; program: string }>
}): Promise<Metadata> {
  const { tenant, program } = await params
  const supabase = await createClient()
  const p = await getPublicProgram(supabase, tenant, program)
  if (!p) return { title: 'Not found' }
  // Shared into a chat or a story far more often than it is typed, so the link preview is the
  // real first impression.
  return {
    title: `${p.title} · ${p.tenantName}`,
    description: p.summary ?? undefined,
    openGraph: { title: p.title, description: p.summary ?? undefined },
  }
}

export default async function ProgramPage({
  params,
}: {
  params: Promise<{ tenant: string; program: string }>
}) {
  const { tenant, program } = await params
  const supabase = await createClient()
  const p = await getPublicProgram(supabase, tenant, program)
  if (!p) notFound()

  return (
    <main className="mx-auto max-w-xl px-6 py-12">
      <p className="text-sm text-muted">{p.tenantName}</p>
      <h1 className="mt-1 text-3xl font-medium text-fg">{p.title}</h1>
      {p.summary && <p className="mt-2 text-base text-muted">{p.summary}</p>}

      {p.description && (
        <div className="mt-6 whitespace-pre-wrap text-sm leading-relaxed text-fg">
          {p.description}
        </div>
      )}

      <div className="mt-8 rounded-2xl border border-border bg-card p-5">
        <BuyButton programId={p.id} priceCents={p.priceCents} currency={p.currency} />
        {/* Say what happens after payment. The account appearing by itself is the feature, but
            unexplained it reads as a surprise signup. */}
        <p className="mt-3 text-xs text-subtle">
          Pay securely with Stripe. We&rsquo;ll email you a sign-in link so you can open the
          programme straight away — no password to make up.
        </p>
      </div>
    </main>
  )
}
