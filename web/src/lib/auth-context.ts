import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'

export type Membership = {
  tenant_id: string
  role: 'owner' | 'trainer' | 'client' | 'admin'
  status: string
  tenants: { name: string; slug: string; branding: Record<string, unknown> } | null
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
    .select('id, onboarded_at')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  const profileId = (profile?.id as string | undefined) ?? user.id
  const onboardedAt = (profile?.onboarded_at as string | null | undefined) ?? null

  const { data } = await supabase
    .from('tenant_members')
    .select('tenant_id, role, status, tenants(name, slug, branding)')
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
  }
})
