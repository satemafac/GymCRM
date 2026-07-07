import { createClient } from '@/lib/supabase/server'
import { slugify } from '@/lib/utils'

// Completes account setup after a session exists — whether that's immediately at
// signup (email confirmation off) or after the user confirms via the callback.
// Idempotent: if the user already belongs to a tenant, it does nothing.
// Pending intent is carried in user_metadata (set at signup):
//   pending_tenant_name/slug -> trainer creates their tenant
//   pending_invite_token     -> client joins an existing tenant
export async function finalizeSignup(): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return

  const { data: memberships } = await supabase
    .from('tenant_members')
    .select('tenant_id')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .limit(1)
  if (memberships && memberships.length > 0) return // already set up

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>

  if (typeof meta.pending_invite_token === 'string' && meta.pending_invite_token) {
    const { error } = await supabase.rpc('accept_invitation', { _token: meta.pending_invite_token })
    if (!error) await supabase.auth.updateUser({ data: { pending_invite_token: null } })
    return
  }

  if (typeof meta.pending_tenant_name === 'string' && meta.pending_tenant_name) {
    const name = meta.pending_tenant_name
    let slug =
      (typeof meta.pending_tenant_slug === 'string' && meta.pending_tenant_slug) || slugify(name)
    let { error } = await supabase.rpc('create_tenant', { _name: name, _slug: slug, _branding: { theme: 'dark' } })
    if (error && /duplicate|unique/i.test(error.message)) {
      slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`
      ;({ error } = await supabase.rpc('create_tenant', { _name: name, _slug: slug, _branding: { theme: 'dark' } }))
    }
    if (!error) {
      await supabase.auth.updateUser({ data: { pending_tenant_name: null, pending_tenant_slug: null } })
    }
  }
}
