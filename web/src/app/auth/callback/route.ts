import { NextResponse, type NextRequest } from 'next/server'
import { type EmailOtpType } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { finalizeSignup } from '@/lib/finalize-signup'

// Handles email links (confirm, recovery, magic) and OAuth callbacks. Supports both
// the token_hash (verifyOtp) and code (PKCE) flows. verifyOtp is preferred because it
// doesn't depend on a code_verifier cookie that email-link clicks often lack.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const next = searchParams.get('next') ?? '/dashboard'

  const supabase = await createClient()
  let established = false

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
    established = !error
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    established = !error
  }

  if (established) {
    await finalizeSignup()
    return NextResponse.redirect(`${origin}${next}`)
  }

  // Supabase confirms the email even when we can't auto-establish the session here
  // (e.g. a missing PKCE verifier on an email-link click). Send them to log in.
  return NextResponse.redirect(`${origin}/login?confirmed=1`)
}
