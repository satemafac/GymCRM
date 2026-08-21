import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { supabaseUrl, supabasePublicKey } from './config'

// Refreshes the Supabase session on every request and guards app routes.
// Public routes: /, /login, /signup, /forgot-password, /invite/*, /auth/*, and static assets.
// /api/ical is token-authed (signed feed URL), so it must bypass the session guard —
// calendar apps subscribe without cookies.
//
// /unsubscribe is the same shape and must stay here: the 64-char token in the link IS the
// credential, and the whole point is that someone can opt out from their inbox without
// remembering a password. Bounce it to /login and the opt-out becomes theoretical — which is
// exactly what this guard did to it until it was added.
const PUBLIC_PREFIXES = ['/login', '/signup', '/forgot-password', '/check-email', '/invite', '/auth', '/unsubscribe', '/p', '/api/webhooks', '/api/cron', '/api/ical']

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    supabaseUrl,
    supabasePublicKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  // IMPORTANT: getUser() (not getSession) revalidates the token with Supabase.
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname
  const isPublic =
    path === '/' || PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(p + '/'))

  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('next', path)
    return NextResponse.redirect(url)
  }

  return response
}
