import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

// Next 16 "proxy" convention (formerly middleware): refreshes the Supabase session
// and guards routes on every request.
export async function proxy(request: NextRequest) {
  return updateSession(request)
}

export const config = {
  // Run on everything except Next internals and static files.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
