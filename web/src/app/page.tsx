import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

// Supabase sometimes redirects email links to the Site URL root (with ?code or an
// error) instead of /auth/callback. Forward those so confirmation still completes.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; error_description?: string; next?: string }>
}) {
  const { code, error_description, next } = await searchParams

  if (code) {
    // Carry `next` through if Supabase preserved it — the recovery flow depends on it to
    // land on /account/password rather than the callback's default of /dashboard. Only
    // relative paths, so this can't be turned into an open redirect.
    const safeNext = next && next.startsWith('/') ? next : null
    const params = new URLSearchParams({ code })
    if (safeNext) params.set('next', safeNext)
    redirect(`/auth/callback?${params.toString()}`)
  }
  if (error_description) redirect(`/login?message=${encodeURIComponent(error_description)}`)

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  redirect(user ? '/dashboard' : '/login')
}
