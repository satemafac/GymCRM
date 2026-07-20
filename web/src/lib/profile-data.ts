import type { createClient } from '@/lib/supabase/server'

type DB = Awaited<ReturnType<typeof createClient>>

export type ProfileRow = {
  id: string
  fullName: string | null
  email: string | null
  phone: string | null
  gender: string | null
  birthDate: string | null
  heightCm: number | null
  weightKg: number | null
  goals: string | null
  limitations: string | null
  trainingFrequency: string | null
  clientType: 'in_person' | 'virtual' | 'hybrid' | null
  onboardedAt: string | null
  /** Storage object path in the private `avatars` bucket, not a URL — sign it to display. */
  avatarPath: string | null
}

// The §3.8 intake fields other than name/goals — the health-and-context ones a trainer
// actually needs. Used to flag a thin profile so the trainer knows to fill the gaps.
const INTAKE_FIELDS: (keyof ProfileRow)[] = [
  'phone',
  'gender',
  'birthDate',
  'heightCm',
  'weightKg',
  'trainingFrequency',
  'clientType',
]

function mapRow(data: Record<string, unknown>): ProfileRow {
  return {
    id: data.id as string,
    fullName: (data.full_name ?? null) as string | null,
    email: (data.email ?? null) as string | null,
    phone: (data.phone ?? null) as string | null,
    gender: (data.gender ?? null) as string | null,
    birthDate: (data.birth_date ?? null) as string | null,
    heightCm: data.height_cm === null ? null : Number(data.height_cm),
    weightKg: data.weight_kg === null ? null : Number(data.weight_kg),
    goals: (data.goals ?? null) as string | null,
    limitations: (data.limitations ?? null) as string | null,
    trainingFrequency: (data.training_frequency ?? null) as string | null,
    clientType: (data.client_type ?? null) as ProfileRow['clientType'],
    onboardedAt: (data.onboarded_at ?? null) as string | null,
    avatarPath: (data.avatar_url ?? null) as string | null,
  }
}

const SELECT =
  'id, full_name, email, phone, gender, birth_date, height_cm, weight_kg, goals, limitations, training_frequency, client_type, onboarded_at, avatar_url'

// Signed URL for an avatar, or null. The bucket is private, so a stored path is useless on
// its own — this is the only way an <img> can render one, and the link expires after the TTL.
export async function signAvatar(
  db: DB,
  path: string | null,
  ttlSeconds = 3600,
): Promise<string | null> {
  if (!path) return null
  const { data } = await db.storage.from('avatars').createSignedUrl(path, ttlSeconds)
  return data?.signedUrl ?? null
}

// RLS scopes reads: a client reads their own row (and dependents'); staff read tenant
// members. So the same call serves the client's own profile screen and the trainer's view.
export async function getProfile(db: DB, id: string): Promise<ProfileRow | null> {
  const { data } = await db.from('profiles').select(SELECT).eq('id', id).maybeSingle()
  return data ? mapRow(data as Record<string, unknown>) : null
}

// A profile counts as "thin" if the intake fields the trainer relies on are mostly empty —
// used to nudge the trainer to ask, not to block anything.
export function isProfileThin(p: ProfileRow): boolean {
  const filled = INTAKE_FIELDS.filter((f) => p[f] != null).length
  return filled < 3
}
