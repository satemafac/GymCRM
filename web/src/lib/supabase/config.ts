// Resolve Supabase URL + public key, supporting both the legacy `anon` key and the
// newer `publishable` key naming (Supabase now issues sb_publishable_… / sb_secret_…).
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!

export const supabasePublicKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!
