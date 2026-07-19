import type { createClient } from '@/lib/supabase/server'

type DB = Awaited<ReturnType<typeof createClient>>

export type ExerciseRow = {
  id: string
  name: string
  category: string
  videoUrl: string | null
  notes: string | null
  isSeeded: boolean
  isActive: boolean
}

// The tenant's library. RLS already scopes reads to members, so the tenant filter here is
// just an index hit rather than a security boundary.
export async function getExercises(db: DB, tenantId: string): Promise<ExerciseRow[]> {
  const { data } = await db
    .from('exercises')
    .select('id, name, category, video_url, notes, is_seeded, is_active')
    .eq('tenant_id', tenantId)
    .order('category', { ascending: true })
    .order('name', { ascending: true })

  return (data ?? []).map((e) => ({
    id: e.id as string,
    name: e.name as string,
    category: e.category as string,
    videoUrl: (e.video_url ?? null) as string | null,
    notes: (e.notes ?? null) as string | null,
    isSeeded: !!e.is_seeded,
    isActive: !!e.is_active,
  }))
}
