'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSessionContext } from '@/lib/auth-context'

// Taking someone off the roster.
//
// The app had no way to do this at all, which is a strange gap for a CRM and became a concrete
// one the first time a programme sale went to a mistyped address: the login could be deleted
// but the person stayed on the client list forever.
//
// Removing a MEMBERSHIP is always the trainer's call — people stop training. Deleting the
// PROFILE is not, so it happens only when the profile has nothing left: no other tenant, no
// login, and no bookings. Anyone with history keeps their record and simply leaves the roster.
//
// This file may export only async functions (see verify:actions).

export async function removeClient(clientId: string): Promise<{ error?: string; ok?: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can manage the roster.' }
  if (!clientId) return { error: 'Missing client.' }
  if (clientId === ctx.profileId) return { error: 'You cannot remove yourself.' }

  const admin = createAdminClient()
  const tenantId = ctx.active.tenant_id

  const { data: member } = await admin
    .from('tenant_members')
    .select('role, profiles!inner(id, full_name, email, auth_user_id)')
    .eq('tenant_id', tenantId)
    .eq('user_id', clientId)
    .maybeSingle()
  if (!member) return { error: 'That person is not on your roster.' }
  if (member.role !== 'client') {
    return { error: 'Only clients can be removed here — change their role first.' }
  }

  const profile = (member as unknown as {
    profiles: { id: string; full_name: string | null; email: string | null; auth_user_id: string | null }
  }).profiles
  const label = profile.full_name || profile.email || 'That client'

  // A guardian whose dependents are still on the roster would orphan them — those accounts
  // exist only through the person managing them.
  const { count: dependents } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('managed_by', clientId)
  if ((dependents ?? 0) > 0) {
    return { error: `${label} manages a family member. Remove them first.` }
  }

  const { error: memberErr } = await admin
    .from('tenant_members')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('user_id', clientId)
  if (memberErr) return { error: memberErr.message }

  // Delete the person entirely only if nothing is left of them anywhere.
  const [{ count: otherTenants }, { count: bookings }] = await Promise.all([
    admin.from('tenant_members').select('tenant_id', { count: 'exact', head: true }).eq('user_id', clientId),
    admin.from('bookings').select('id', { count: 'exact', head: true }).eq('client_id', clientId),
  ])

  let deleted = false
  if ((otherTenants ?? 0) === 0 && (bookings ?? 0) === 0 && !profile.auth_user_id) {
    const { error } = await admin.from('profiles').delete().eq('id', clientId)
    deleted = !error
  }

  revalidatePath('/dashboard/clients')
  revalidatePath('/dashboard/business')
  return {
    ok: deleted
      ? `Removed ${label} and deleted their empty profile.`
      : `Removed ${label} from your roster. Their history is kept.`,
  }
}
