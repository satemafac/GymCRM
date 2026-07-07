import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

// Supabase sometimes redirects email links to the Site URL root (with ?code or an
// error) instead of /auth/callback. Forward those so confirmation still completes.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; error_description?: string }>
}) {
  const { code, error_description } = await searchParams

  if (code) redirect(`/auth/callback?code=${code}`)
  if (error_description) redirect(`/login?message=${encodeURIComponent(error_description)}`)

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  redirect(user ? '/dashboard' : '/login')
}
