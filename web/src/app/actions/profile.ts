'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { onboardingSchema } from '@/lib/validators'
import { ftInToCm, lbToKg } from '@/lib/units'

export type ActionState = { error?: string; ok?: string } | undefined

// Shared writer for both the onboarding step and later profile edits — same fields, same
// validation. Writes with the CALLER's client, so RLS (profiles_update_self) guarantees a
// client can only ever touch their own row.
async function writeProfile(
  formData: FormData,
): Promise<{ error: string } | { ok: true; profileId: string }> {
  const ctx = await getSessionContext()
  if (!ctx?.profileId) return { error: 'Sign in first.' }

  const parsed = onboardingSchema.safeParse({
    fullName: formData.get('fullName'),
    phone: formData.get('phone') || undefined,
    gender: formData.get('gender') || undefined,
    birthDate: formData.get('birthDate') || undefined,
    heightFeet: formData.get('heightFeet') || undefined,
    heightInches: formData.get('heightInches') || undefined,
    weightLb: formData.get('weightLb') || undefined,
    goals: formData.get('goals') || undefined,
    limitations: formData.get('limitations') || undefined,
    trainingFrequency: formData.get('trainingFrequency') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const d = parsed.data

  // Imperial -> the canonical metric columns. Height needs both parts, so it converts only
  // when feet is given; a lone "3 inches" is not a height.
  const heightCm = d.heightFeet != null ? ftInToCm(d.heightFeet, d.heightInches ?? 0) : null
  const weightKg = d.weightLb != null ? lbToKg(d.weightLb) : null

  const supabase = await createClient()
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: d.fullName,
      phone: d.phone ?? null,
      gender: d.gender ?? null,
      birth_date: d.birthDate ?? null,
      height_cm: heightCm,
      weight_kg: weightKg,
      goals: d.goals ?? null,
      limitations: d.limitations ?? null,
      training_frequency: d.trainingFrequency ?? null,
      // client_type is absent on purpose. It is trainer-owned now, and leaving it in this
      // update would send `null` on every profile save — which the guard trigger rejects,
      // breaking a save that has nothing to do with client type.
    })
    .eq('id', ctx.profileId)
  if (error) return { error: error.message }

  return { ok: true, profileId: ctx.profileId }
}

// Onboarding: save the intake AND stamp onboarded_at, then leave the flow. Stamping is what
// tells the dashboard gate to stop redirecting here.
export async function completeOnboarding(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await writeProfile(formData)
  if ('error' in result) return { error: result.error }

  const supabase = await createClient()
  await supabase
    .from('profiles')
    .update({ onboarded_at: new Date().toISOString() })
    .eq('id', result.profileId)

  revalidatePath('/dashboard')
  redirect('/dashboard')
}

// Skip: don't collect anything, but stamp onboarded_at so the client isn't nagged on every
// visit. Agency over coercion — the trainer sees a thin profile and can ask in person, and
// the client can fill it later from the profile screen.
export async function skipOnboarding(): Promise<void> {
  const ctx = await getSessionContext()
  if (!ctx?.profileId) redirect('/dashboard')

  const supabase = await createClient()
  await supabase
    .from('profiles')
    .update({ onboarded_at: new Date().toISOString() })
    .eq('id', ctx.profileId)

  revalidatePath('/dashboard')
  redirect('/dashboard')
}

// Later edits from the profile screen. Same write, but stays put and reports success inline
// rather than redirecting.
export async function saveProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await writeProfile(formData)
  if ('error' in result) return { error: result.error }
  revalidatePath('/dashboard/profile')
  revalidatePath('/dashboard')
  return { ok: 'Saved.' }
}

// --- Avatar -----------------------------------------------------------------

const AVATAR_MAX = 2 * 1024 * 1024

// Upload a profile picture and record its storage path.
//
// The path is built SERVER-SIDE from the caller's own tenant and profile — never from
// anything the browser sent. The storage policies key off those first two segments, so
// letting the client name its own path would hand it the authorisation decision. Stable
// path (no random suffix) with upsert, so a new photo simply replaces the old object.
export async function uploadAvatar(file: File): Promise<{ error?: string; ok?: boolean }> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.profileId) return { error: 'Sign in first.' }
  if (!file || file.size === 0) return { error: 'No photo selected.' }
  if (file.size > AVATAR_MAX) return { error: 'Photo must be under 2 MB.' }
  if (!file.type.startsWith('image/')) return { error: 'That is not an image.' }

  const supabase = await createClient()
  const path = `${ctx.active.tenant_id}/${ctx.profileId}/avatar`
  const { error: upErr } = await supabase.storage
    .from('avatars')
    .upload(path, file, { upsert: true, contentType: file.type })
  if (upErr) return { error: upErr.message }

  // avatar_url holds the object PATH (the bucket is private); it's signed at render.
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_url: path })
    .eq('id', ctx.profileId)
  if (error) return { error: error.message }

  revalidatePath('/dashboard/profile')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function removeAvatar(): Promise<{ error?: string; ok?: boolean }> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.profileId) return { error: 'Sign in first.' }

  const supabase = await createClient()
  const path = `${ctx.active.tenant_id}/${ctx.profileId}/avatar`
  // Clear the pointer first: even if the object delete fails, the app must stop showing it.
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_url: null })
    .eq('id', ctx.profileId)
  if (error) return { error: error.message }
  await supabase.storage.from('avatars').remove([path])

  revalidatePath('/dashboard/profile')
  revalidatePath('/dashboard')
  return { ok: true }
}
