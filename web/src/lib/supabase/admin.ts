import { createClient } from '@supabase/supabase-js'

// Service-role client — bypasses RLS. ONLY use in trusted server code (cron, admin).
// Never import this into client components or expose the service key.
export function createAdminClient() {
  return createClient(
    process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY)!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
}
