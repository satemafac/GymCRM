import { createBrowserClient } from '@supabase/ssr'
import { supabaseUrl, supabasePublicKey } from './config'

// Browser-side Supabase client (publishable/anon key). RLS enforces access.
export function createClient() {
  return createBrowserClient(supabaseUrl, supabasePublicKey)
}
