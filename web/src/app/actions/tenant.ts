'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { businessSchema } from '@/lib/validators'
import { slugify } from '@/lib/utils'

const schema = z.object({ businessName: z.string().min(2, 'Enter your business name') })

export type ActionState = { error?: string; ok?: string } | undefined

// Edit the business identity clients see: name and bio. Coach-only, and the caller's own
// tenant only — the update runs with their client, and tenants_update (owner/admin) plus a
// column-scoped grant mean they can touch only name/bio on the tenant they belong to.
export async function updateBusiness(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can edit the business.' }

  const parsed = businessSchema.safeParse({
    name: formData.get('name'),
    bio: formData.get('bio') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tenants')
    .update({ name: parsed.data.name, bio: parsed.data.bio ?? null })
    .eq('id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'Only an owner can edit the business.' }

  revalidatePath('/dashboard/business')
  revalidatePath('/dashboard')
  return { ok: 'Saved.' }
}

// First-login fallback: a trainer who has no workspace yet names their business and
// we create the tenant (with them as owner). Guarantees setup even if the automatic
// post-confirmation creation didn't fire.
export async function createWorkspace(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = schema.safeParse({ businessName: formData.get('businessName') })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'You are not signed in.' }

  const { data: existing } = await supabase
    .from('tenant_members')
    .select('tenant_id')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .limit(1)
  if (existing && existing.length > 0) redirect('/dashboard')

  let slug = slugify(parsed.data.businessName)
  let { error } = await supabase.rpc('create_tenant', {
    _name: parsed.data.businessName,
    _slug: slug,
    _branding: { theme: 'dark' },
  })
  if (error && /duplicate|unique/i.test(error.message)) {
    slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`
    ;({ error } = await supabase.rpc('create_tenant', {
      _name: parsed.data.businessName,
      _slug: slug,
      _branding: { theme: 'dark' },
    }))
  }
  if (error) return { error: error.message }

  redirect('/dashboard')
}
