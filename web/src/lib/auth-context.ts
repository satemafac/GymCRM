import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { hasNutritionAccess, hasProgrammingAccess, type ClientTypeValue } from '@/lib/client-type'

export type Membership = {
  tenant_id: string
  role: 'owner' | 'trainer' | 'client' | 'admin'
  status: string
  tenants: {
    name: string
    slug: string
    branding: Record<string, unknown>
    /** The client waiver, if the trainer has written one. Empty/null = no waiver gate. */
    waiver_text: string | null
    /** Bumped by a DB trigger whenever the agreement AS READ changes — its wording, or a
     *  policy number or business name it quotes — so a change re-prompts everyone. */
    waiver_version: number
    /** Raw policy blob; read it with readPolicies(). The agreement quotes two of its numbers. */
    policies: Record<string, unknown> | null
  } | null
}

export type SessionContext = {
  user: { id: string; email?: string }
  /** The caller's CLIENT/athlete profile id — use this for client_id, not user.id.
   *  Equal to user.id for accounts created before family accounts. */
  profileId: string
  memberships: Membership[]
  active: Membership | null
  isCoach: boolean
  /** Null until the client has been through onboarding. Used to gate the flow. */
  onboardedAt: string | null
  /** How the trainer says this client trains. Trainer-owned; a DB trigger enforces that. */
  clientType: ClientTypeValue | null
  /**
   * Whether this person sees workouts and programming. Staff always do. One derived value so
   * the nav, the routes and every page read the same thing rather than each re-deriving it.
   *
   * NOT the security boundary — RLS is. A client gated here still gets zero template rows
   * from Postgres, which is what makes the upgrade sellable rather than a hidden tab.
   */
  hasProgramming: boolean
  /** Whether this CLIENT tracks nutrition (O7). Staff never do — they see it on each client. */
  hasNutrition: boolean
}

// Current signed-in user plus their tenant memberships and active tenant.
// Identity note: profiles.id is decoupled from auth.users.id (so guardians can manage
// login-less dependents), so memberships are keyed by the PROFILE id.
//
// WRAPPED IN cache() — this is per-request memoisation, not caching across requests, so it
// never serves one user's session to another. It matters because the dashboard layout and
// every page both call this, and each call costs THREE sequential network round trips
// (auth.getUser validates the JWT against Supabase, then profiles, then tenant_members).
// Against hosted Supabase that duplicate was roughly half a second of dead time on every
// tab switch, before a single byte of page data was fetched.
export const getSessionContext = cache(async function getSessionContext(): Promise<SessionContext | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, onboarded_at, client_type')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  const profileId = (profile?.id as string | undefined) ?? user.id
  const onboardedAt = (profile?.onboarded_at as string | null | undefined) ?? null
  const clientType = (profile?.client_type as ClientTypeValue | null | undefined) ?? null

  const { data } = await supabase
    .from('tenant_members')
    // The waiver columns ride along on the join the layout already needs, so gating on it
    // costs no extra round trip — this function is on the critical path of every page.
    .select('tenant_id, role, status, tenants(name, slug, branding, waiver_text, waiver_version, policies)')
    .eq('user_id', profileId)
    .eq('status', 'active')

  const memberships = (data ?? []) as unknown as Membership[]
  const active = memberships[0] ?? null
  const isCoach = !!active && ['owner', 'trainer', 'admin'].includes(active.role)

  return {
    user: { id: user.id, email: user.email },
    profileId,
    memberships,
    active,
    isCoach,
    onboardedAt,
    clientType,
    hasProgramming: isCoach || hasProgrammingAccess(clientType),
    hasNutrition: !isCoach && hasNutritionAccess(clientType),
  }
})
