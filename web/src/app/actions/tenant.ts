'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { slugify } from '@/lib/utils'

const schema = z.object({ businessName: z.string().min(2, 'Enter your business name') })

export type ActionState = { error?: string } | undefined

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
