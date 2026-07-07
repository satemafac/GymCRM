import { createClient } from '@/lib/supabase/server'

export type Membership = {
  tenant_id: string
  role: 'owner' | 'trainer' | 'client' | 'admin'
  status: string
  tenants: { name: string; slug: string; branding: Record<string, unknown> } | null
}

export type SessionContext = {
  user: { id: string; email?: string }
  memberships: Membership[]
  active: Membership | null
  isCoach: boolean
}

// Current signed-in user plus their tenant memberships and active tenant.
// v1 uses the first active membership; later the subdomain selects the tenant.
export async function getSessionContext(): Promise<SessionContext | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data } = await supabase
    .from('tenant_members')
    .select('tenant_id, role, status, tenants(name, slug, branding)')
    .eq('user_id', user.id)
    .eq('status', 'active')

  const memberships = (data ?? []) as unknown as Membership[]
  const active = memberships[0] ?? null
  const isCoach = !!active && ['owner', 'trainer', 'admin'].includes(active.role)

  return { user: { id: user.id, email: user.email }, memberships, active, isCoach }
}
