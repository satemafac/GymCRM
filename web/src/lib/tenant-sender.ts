import type { createAdminClient } from '@/lib/supabase/admin'
import type { TenantSender } from '@/lib/email-sender'

type Admin = ReturnType<typeof createAdminClient>

/**
 * The one lookup behind every email a studio sends: its business name (the From display name)
 * and its owner's address (the Reply-To). Service role, because the caller may be a webhook or
 * a cron with no session, and because a client's RLS view does not include the owner's profile.
 * The tenant id always comes from server state (the session's active tenant, a booking row, a
 * Stripe session's metadata), never from a form.
 *
 * Never throws: a failed read yields nulls, and senderHeaders() turns nulls into the platform
 * address — an email from the platform is better than no email.
 */
export async function tenantSender(admin: Admin, tenantId: string): Promise<TenantSender> {
  try {
    const [{ data: tenant }, { data: owner }] = await Promise.all([
      admin.from('tenants').select('name').eq('id', tenantId).maybeSingle(),
      // The earliest active owner — the person who made the workspace, in practice the only one.
      admin
        .from('tenant_members')
        .select('profiles:user_id(email)')
        .eq('tenant_id', tenantId)
        .eq('role', 'owner')
        .eq('status', 'active')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
    ])
    const profile = (owner as { profiles?: { email?: string | null } | null } | null)?.profiles
    return { name: (tenant?.name as string | undefined) ?? null, ownerEmail: profile?.email ?? null }
  } catch {
    return { name: null, ownerEmail: null }
  }
}
