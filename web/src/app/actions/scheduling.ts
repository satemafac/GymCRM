'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { slugify } from '@/lib/utils'
import {
  locationSchema,
  availabilityRuleSchema,
  availabilityBlockSchema,
  packageSchema,
  packageUpdateSchema,
} from '@/lib/validators'
import { studioTimeToIso } from '@/lib/studio-time'
import { sendOfferAndNotify } from '@/lib/package-offer-send'
import { parseShownTo } from '@/lib/package-audience'

export type ActionState = { error?: string; ok?: string } | undefined

// Every mutation here is staff-only. RLS enforces it at the database (has_tenant_role),
// this guard just returns friendly copy before we hit the DB.
async function requireCoach() {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return null
  return ctx
}

function refresh() {
  revalidatePath('/dashboard')
  revalidatePath('/dashboard/scheduling')
}

// --- Locations -------------------------------------------------------------

export async function createLocation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage locations.' }

  const parsed = locationSchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug') || undefined,
    timezone: formData.get('timezone') || undefined,
    address: formData.get('address') || undefined,
    isActive: formData.get('isActive') ?? true,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const base = parsed.data.slug ? slugify(parsed.data.slug) : slugify(parsed.data.name)
  const row = {
    tenant_id: ctx.active.tenant_id,
    name: parsed.data.name,
    timezone: parsed.data.timezone,
    address: parsed.data.address ?? null,
    is_active: parsed.data.isActive,
  }

  let { error } = await supabase.from('locations').insert({ ...row, slug: base })
  if (error && /duplicate|unique/i.test(error.message)) {
    const slug = `${base}-${Math.random().toString(36).slice(2, 6)}`
    ;({ error } = await supabase.from('locations').insert({ ...row, slug }))
  }
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Location added.' }
}

export async function updateLocation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx) return { error: 'Only trainers can manage locations.' }
  const id = formData.get('id')
  if (typeof id !== 'string' || !id) return { error: 'Missing location.' }

  // Build the update set from only the fields actually present, so we never
  // clobber unspecified columns with schema defaults.
  const updates: Record<string, unknown> = {}
  const name = formData.get('name')
  if (typeof name === 'string' && name) updates.name = name
  const timezone = formData.get('timezone')
  if (typeof timezone === 'string' && timezone) updates.timezone = timezone
  const address = formData.get('address')
  if (address !== null) updates.address = (address as string) || null
  const isActive = formData.get('isActive')
  if (isActive !== null) updates.is_active = isActive === 'true' || isActive === 'on'
  if (Object.keys(updates).length === 0) return { error: 'Nothing to update.' }

  const supabase = await createClient()
  const { error } = await supabase.from('locations').update(updates).eq('id', id)
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Location updated.' }
}

export async function deleteLocation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx) return { error: 'Only trainers can manage locations.' }
  const id = formData.get('id')
  if (typeof id !== 'string' || !id) return { error: 'Missing location.' }

  const supabase = await createClient()
  const { error } = await supabase.from('locations').delete().eq('id', id)
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Location removed.' }
}

// --- Availability rules (weekly recurring) ---------------------------------

export async function createAvailabilityRule(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can set availability.' }

  const parsed = availabilityRuleSchema.safeParse({
    locationId: formData.get('locationId') || undefined,
    trainerId: formData.get('trainerId') || undefined,
    weekday: formData.get('weekday'),
    startTime: formData.get('startTime'),
    endTime: formData.get('endTime'),
    slotMinutes: formData.get('slotMinutes') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  if (parsed.data.startTime >= parsed.data.endTime)
    return { error: 'End time must be after start time.' }

  const supabase = await createClient()
  const { error } = await supabase.from('availability_rules').insert({
    tenant_id: ctx.active.tenant_id,
    location_id: parsed.data.locationId ?? null,
    trainer_id: parsed.data.trainerId ?? null,
    weekday: parsed.data.weekday,
    start_time: parsed.data.startTime,
    end_time: parsed.data.endTime,
    slot_minutes: parsed.data.slotMinutes,
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Availability added.' }
}

export async function deleteAvailabilityRule(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx) return { error: 'Only trainers can set availability.' }
  const id = formData.get('id')
  if (typeof id !== 'string' || !id) return { error: 'Missing rule.' }

  const supabase = await createClient()
  const { error } = await supabase.from('availability_rules').delete().eq('id', id)
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Availability removed.' }
}

// Edit one window in place. Adjusting a Tuesday to start half an hour later should not
// mean deleting and rebuilding it — that loses the row and any future reference to it.
export async function updateAvailabilityRule(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can set availability.' }

  const id = formData.get('id')
  if (typeof id !== 'string' || !id) return { error: 'Missing rule.' }

  const parsed = availabilityRuleSchema.safeParse({
    locationId: formData.get('locationId') || undefined,
    weekday: formData.get('weekday'),
    startTime: formData.get('startTime'),
    endTime: formData.get('endTime'),
    slotMinutes: formData.get('slotMinutes') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  if (parsed.data.startTime >= parsed.data.endTime)
    return { error: 'End time must be after start time.' }

  const supabase = await createClient()
  // Scoped to the caller's tenant as well as the id — availability_rules_manage already
  // enforces this, but the extra predicate keeps a stray id from another tenant inert.
  const { data: updated, error } = await supabase
    .from('availability_rules')
    .update({
      location_id: parsed.data.locationId ?? null,
      weekday: parsed.data.weekday,
      start_time: parsed.data.startTime,
      end_time: parsed.data.endTime,
      slot_minutes: parsed.data.slotMinutes,
    })
    .eq('id', id)
    .eq('tenant_id', ctx.active.tenant_id)
    .select('id')
  if (error) return { error: error.message }
  // A zero-row update is not success: the window was deleted in another tab, or the id
  // belongs to another tenant. Saying "updated" would close the form over a silent no-op.
  if (!updated || updated.length === 0) {
    return { error: 'That window no longer exists — refresh and try again.' }
  }

  refresh()
  return { ok: 'Availability updated.' }
}

// --- Availability blocks (one-off time off) --------------------------------

export async function createAvailabilityBlock(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can block time off.' }

  const parsed = availabilityBlockSchema.safeParse({
    locationId: formData.get('locationId') || undefined,
    startsAt: formData.get('startsAt'),
    endsAt: formData.get('endsAt'),
    reason: formData.get('reason') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  // Studio wall-clock, like every typed time (lib/studio-time.ts).
  const startIso = studioTimeToIso(parsed.data.startsAt)
  const endIso = studioTimeToIso(parsed.data.endsAt)
  if (!startIso || !endIso) return { error: 'Pick a time.' }
  const startsAt = new Date(startIso)
  const endsAt = new Date(endIso)
  if (endsAt <= startsAt) return { error: 'End must be after start.' }

  const supabase = await createClient()
  const { error } = await supabase.from('availability_blocks').insert({
    tenant_id: ctx.active.tenant_id,
    location_id: parsed.data.locationId ?? null,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    reason: parsed.data.reason ?? null,
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Time off blocked.' }
}

export async function deleteAvailabilityBlock(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx) return { error: 'Only trainers can block time off.' }
  const id = formData.get('id')
  if (typeof id !== 'string' || !id) return { error: 'Missing block.' }

  const supabase = await createClient()
  const { error } = await supabase.from('availability_blocks').delete().eq('id', id)
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Block removed.' }
}

// --- Packages (sellable products) ------------------------------------------

export async function createPackage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage packages.' }

  const parsed = packageSchema.safeParse({
    name: formData.get('name'),
    description: formData.get('description') || undefined,
    kind: formData.get('kind') || undefined,
    sessionCount: formData.get('sessionCount'),
    priceCents: formData.get('priceCents'),
    currency: formData.get('currency') || undefined,
    interval: formData.get('interval') || undefined,
    creditValidityDays: formData.get('creditValidityDays') || undefined,
    grantsProgramming: formData.get('grantsProgramming') ? true : undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  if (parsed.data.kind === 'subscription' && !parsed.data.interval)
    return { error: 'Subscriptions need a billing interval.' }

  const supabase = await createClient()
  const { error } = await supabase.from('packages').insert({
    tenant_id: ctx.active.tenant_id,
    name: parsed.data.name,
    description: parsed.data.description ?? null,
    kind: parsed.data.kind,
    session_count: parsed.data.sessionCount,
    price_cents: parsed.data.priceCents,
    currency: parsed.data.currency,
    interval: parsed.data.interval ?? null,
    credit_validity_days: parsed.data.creditValidityDays ?? null,
    grants_programming: parsed.data.grantsProgramming ?? false,
    // Who sees it in the shop (his email of 2026-12-02). Anything but a listed choice is null:
    // by its sessions.
    shown_to: parseShownTo(formData.get('shownTo')),
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Package created.' }
}

export async function setPackageActive(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx) return { error: 'Only trainers can manage packages.' }
  const id = formData.get('id')
  if (typeof id !== 'string' || !id) return { error: 'Missing package.' }
  const isActive = formData.get('isActive') === 'true'

  const supabase = await createClient()
  const { error } = await supabase.from('packages').update({ is_active: isActive }).eq('id', id)
  if (error) return { error: error.message }

  refresh()
  return { ok: isActive ? 'Back in the shop.' : 'Hidden from the shop. You can still send it to a client.' }
}

// Edit a package (O22). New purchases get the new terms; anyone who has bought keeps theirs — an
// order snapshots its sessions and price at checkout, and a subscription renews from its own
// sessions_per_cycle at the price Stripe holds. Credit validity is read when credits are granted,
// so a new one applies to purchases from now on.
export async function updatePackage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can manage packages.' }

  const parsed = packageUpdateSchema.safeParse({
    id: formData.get('id'),
    name: formData.get('name'),
    description: formData.get('description') || undefined,
    sessionCount: formData.get('sessionCount'),
    priceCents: formData.get('priceCents'),
    interval: formData.get('interval') || undefined,
    creditValidityDays: formData.get('creditValidityDays') || undefined,
    grantsProgramming: formData.get('grantsProgramming') ? true : undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data: current } = await supabase.from('packages').select('kind').eq('id', parsed.data.id).maybeSingle()
  if (!current) return { error: 'Package not found.' }
  const isSub = current.kind === 'subscription'
  if (isSub && !parsed.data.interval) return { error: 'Subscriptions need a billing interval.' }

  const { data, error } = await supabase
    .from('packages')
    .update({
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      session_count: parsed.data.sessionCount,
      price_cents: parsed.data.priceCents,
      interval: isSub ? parsed.data.interval : null,
      credit_validity_days: isSub ? null : (parsed.data.creditValidityDays ?? null),
      grants_programming: parsed.data.grantsProgramming ?? false,
      shown_to: parseShownTo(formData.get('shownTo')),
    })
    .eq('id', parsed.data.id)
    .select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'Package not found.' }

  refresh()
  return { ok: 'Saved. New purchases get these terms; anyone who already bought keeps theirs.' }
}

// Remove a package nobody has bought (O22). One that has been bought is refused by the database
// (packages_guard_delete) — its sales and the client's credit history name it.
export async function deletePackage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx) return { error: 'Only trainers can manage packages.' }
  const id = formData.get('id')
  if (typeof id !== 'string' || !id) return { error: 'Missing package.' }

  const supabase = await createClient()
  const { data, error } = await supabase.from('packages').delete().eq('id', id).select('id')
  if (error) {
    return {
      error: /package_in_use/.test(error.message)
        ? 'Someone has bought this package, so it stays for their history. Hide it from the shop instead.'
        : error.message,
    }
  }
  if (!data?.length) return { error: 'Package not found.' }

  refresh()
  return { ok: 'Package removed.' }
}

// Send a package to one client (O22): it appears on their screen and can be bought there even
// when it is hidden from the shop. The body is lib/package-offer-send.ts.
export async function sendPackageOffer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can send packages.' }
  const packageId = formData.get('packageId')
  const clientId = formData.get('clientId')
  if (typeof packageId !== 'string' || !packageId) return { error: 'Missing package.' }
  if (typeof clientId !== 'string' || !clientId) return { error: 'Pick a client.' }

  const supabase = await createClient()
  const result = await sendOfferAndNotify(supabase, { tenantId: ctx.active.tenant_id, packageId, clientId })
  if (result.ok) refresh()
  return result
}

// Take an offer back. It leaves their screen and the checkout stops honouring it; the row stays,
// stamped, as the record of what was sent.
export async function withdrawPackageOffer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx) return { error: 'Only trainers can manage packages.' }
  const id = formData.get('id')
  if (typeof id !== 'string' || !id) return { error: 'Missing offer.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('package_offers')
    .update({ withdrawn_at: new Date().toISOString() })
    .eq('id', id)
    .is('withdrawn_at', null)
    .select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'That offer was already withdrawn.' }

  refresh()
  return { ok: 'Withdrawn.' }
}

// --- Client → location assignment ------------------------------------------

// Pin a client to a home location (or clear it with an empty value). Staff only;
// the members_manage RLS policy enforces this at the database too.
export async function assignClientLocation(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireCoach()
  if (!ctx?.active) return { error: 'Only trainers can assign locations.' }
  const clientId = formData.get('clientId')
  if (typeof clientId !== 'string' || !clientId) return { error: 'Missing client.' }
  const locationId = formData.get('locationId')
  const value = typeof locationId === 'string' && locationId ? locationId : null

  const supabase = await createClient()
  const { error } = await supabase
    .from('tenant_members')
    .update({ location_id: value })
    .eq('tenant_id', ctx.active.tenant_id)
    .eq('user_id', clientId)
    .eq('role', 'client')
  if (error) return { error: error.message }

  refresh()
  return { ok: value ? 'Location assigned.' : 'Location cleared.' }
}
