'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { readBranding } from '@/lib/branding'
import { getSessionContext } from '@/lib/auth-context'
import { businessSchema, policiesSchema, brandingSchema, reminderTimesSchema } from '@/lib/validators'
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
    waiverText: formData.get('waiverText') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  // waiver_version is deliberately absent: a DB trigger derives it from whether the agreement
  // AS A CLIENT READS IT changed (20261004000001), and the column-scoped grant doesn't include
  // it. Editing the wording — or renaming a business the agreement quotes — therefore always
  // re-prompts every client, and cannot be made not to.
  const { data, error } = await supabase
    .from('tenants')
    .update({
      name: parsed.data.name,
      bio: parsed.data.bio ?? null,
      waiver_text: parsed.data.waiverText ?? null,
    })
    .eq('id', ctx.active.tenant_id)
    .select('id, waiver_version, waiver_text')
  if (error) return { error: error.message }
  if (!data || data.length === 0) return { error: 'Only an owner can edit the business.' }

  revalidatePath('/dashboard/business')
  revalidatePath('/dashboard')
  return { ok: savedMessage(ctx.active.tenants?.waiver_version, data[0]) }
}

/**
 * "Saved." — plus, when the save changed what clients read, that they will all be asked again.
 * The trigger decides; this only reports it, comparing the version before the save (from the
 * session) with the one the database returned.
 */
function savedMessage(
  before: number | undefined,
  after: { waiver_version: number | null; waiver_text: string | null } | undefined,
): string {
  const bumped =
    before !== undefined && after?.waiver_version != null && after.waiver_version > before
  return bumped && after?.waiver_text?.trim()
    ? 'Saved. Your agreement changed, so every client will be asked to agree again.'
    : 'Saved.'
}

// The two policy numbers that drive money: how late a client can cancel without losing the
// credit, and how long credits live once they aren't on a subscription. Both go through an
// RPC rather than a column grant — `policies` is a jsonb blob, and granting UPDATE on it
// would let a crafted request rewrite any policy in it, not just these two.
export async function updatePolicies(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can edit policies.' }

  const parsed = policiesSchema.safeParse({
    cancellationWindowHours: formData.get('cancellationWindowHours'),
    creditValidityDays: formData.get('creditValidityDays'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_tenant_policies', {
    _tenant: ctx.active.tenant_id,
    _cancellation_window_hours: parsed.data.cancellationWindowHours,
    _credit_validity_days: parsed.data.creditValidityDays,
  })
  if (error) return { error: error.message }

  // The agreement quotes these numbers, so this save may have re-asked every client. Say so.
  const { data: after } = await supabase
    .from('tenants')
    .select('waiver_version, waiver_text')
    .eq('id', ctx.active.tenant_id)
    .maybeSingle()

  revalidatePath('/dashboard/business')
  revalidatePath('/dashboard/scheduling')
  return { ok: savedMessage(ctx.active.tenants?.waiver_version, after ?? undefined) }
}

// When reminders go out (O20b/c): the hour a pending check-in is reminded on its due day, and
// the hour — or none — a workout is reminded on the morning it is due. Through an RPC, like the
// policies above, so the form can write these two keys and nothing else in the blob. Neither is
// quoted by the client agreement, so saving them re-asks nobody.
export async function updateReminderTimes(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can change reminder times.' }

  const parsed = reminderTimesSchema.safeParse({
    checkInHour: formData.get('checkInHour'),
    workoutHour: formData.get('workoutHour'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_reminder_times', {
    _tenant: ctx.active.tenant_id,
    _check_in_hour: parsed.data.checkInHour,
    _workout_hour: parsed.data.workoutHour === 'off' ? null : parsed.data.workoutHour,
  })
  if (error) return { error: error.message }

  revalidatePath('/dashboard/business')
  return { ok: 'Saved.' }
}

// First-login fallback: a trainer who has no workspace yet names their business and
// we create the tenant (with them as owner). Guarantees setup even if the automatic
// post-confirmation creation didn't fire.
const LOGO_MAX = 512 * 1024

/**
 * The trainer's logo and accent colour.
 *
 * `tenants.branding` has been on the table since Phase 0 and read by nothing — go-live 1.7
 * asks him for a logo and colours and there has been nowhere to put them. Phase 3.7 §7.
 *
 * The file is optional on every save: he may be changing only the colour, and re-uploading
 * the same logo to change a hex would be a silly tax.
 */
export async function updateBranding(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can edit the business.' }

  const parsed = brandingSchema.safeParse({ accentColor: formData.get('accentColor') || undefined })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const accent = parsed.data.accentColor?.trim() || null

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const path = `${tenantId}/logo`

  const current = readBranding(ctx.active.tenants?.branding)
  let logoPath = current.logoUrl

  const file = formData.get('logo')
  if (file instanceof File && file.size > 0) {
    if (file.size > LOGO_MAX) return { error: 'Logo must be under 512 KB.' }
    if (!file.type.startsWith('image/')) return { error: 'That is not an image.' }
    const { error: upErr } = await supabase.storage
      .from('branding')
      .upload(path, file, { upsert: true, contentType: file.type })
    if (upErr) return { error: upErr.message }
    logoPath = path
  }

  // The RPC re-checks the role, the hex shape and that the logo key belongs to this tenant.
  // It writes two keys and leaves the rest of the blob alone — `theme` decides how the whole
  // product looks and is not this form's business.
  const { error } = await supabase.rpc('set_tenant_branding', {
    _tenant: tenantId,
    _logo_url: logoPath,
    _accent_color: accent,
  })
  if (error) return { error: error.message }

  revalidatePath('/dashboard/business')
  revalidatePath('/dashboard', 'layout')
  return { ok: 'Branding saved.' }
}

export async function removeLogo(): Promise<{ error?: string; ok?: boolean }> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can edit the business.' }

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const current = readBranding(ctx.active.tenants?.branding)

  // Clear the pointer first: if the object delete fails, the app must still stop showing it.
  const { error } = await supabase.rpc('set_tenant_branding', {
    _tenant: tenantId,
    _logo_url: null,
    _accent_color: current.accentColor,
  })
  if (error) return { error: error.message }
  await supabase.storage.from('branding').remove([`${tenantId}/logo`])

  revalidatePath('/dashboard/business')
  revalidatePath('/dashboard', 'layout')
  return { ok: true }
}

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
