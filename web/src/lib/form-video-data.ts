import type { SupabaseClient } from '@supabase/supabase-js'

type Db = SupabaseClient

export const FORM_VIDEO_BUCKET = 'form-videos'

/** 100 MB, matching the bucket's file_size_limit so the browser refuses before the upload. */
export const FORM_VIDEO_MAX_BYTES = 100 * 1024 * 1024

/** Matches the bucket's allowed_mime_types. iOS records quicktime, Android mp4/webm. */
export const FORM_VIDEO_MIME_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const

export type FormVideoStatus = 'pending' | 'submitted' | 'reviewed'

export type FormVideoRow = {
  id: string
  clientId: string
  clientName: string | null
  assignmentId: string
  templateItemId: string | null
  exerciseName: string
  status: FormVideoStatus
  clientNote: string | null
  trainerNote: string | null
  reviewedAt: string | null
  createdAt: string
  /** Signed for a short window; null if signing failed. Never a public path — the bucket is private. */
  url: string | null
}

// Signed reads, minted server-side, exactly like check-in progress photos. Ten minutes is
// long enough to watch a 60-second clip a few times and short enough that a URL pasted
// somewhere it shouldn't be goes stale on its own.
const SIGNED_TTL_SECONDS = 600

async function sign(db: Db, paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (paths.length === 0) return out
  const { data } = await db.storage.from(FORM_VIDEO_BUCKET).createSignedUrls(paths, SIGNED_TTL_SECONDS)
  for (const row of data ?? []) {
    if (row.signedUrl && row.path) out.set(row.path, row.signedUrl)
  }
  return out
}

type Raw = {
  id: string
  client_id: string
  assignment_id: string
  template_item_id: string | null
  exercise_name: string
  storage_path: string
  status: FormVideoStatus
  client_note: string | null
  trainer_note: string | null
  reviewed_at: string | null
  created_at: string
}

async function hydrate(db: Db, rows: Raw[], names: Map<string, string | null>): Promise<FormVideoRow[]> {
  const urls = await sign(db, rows.map((r) => r.storage_path))
  return rows.map((r) => ({
    id: r.id,
    clientId: r.client_id,
    clientName: names.get(r.client_id) ?? null,
    assignmentId: r.assignment_id,
    templateItemId: r.template_item_id,
    exerciseName: r.exercise_name,
    status: r.status,
    clientNote: r.client_note,
    trainerNote: r.trainer_note,
    reviewedAt: r.reviewed_at,
    createdAt: r.created_at,
    url: urls.get(r.storage_path) ?? null,
  }))
}

async function nameMap(db: Db, clientIds: string[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(clientIds)]
  if (ids.length === 0) return new Map()
  const { data } = await db.from('profiles').select('id, full_name, email').in('id', ids)
  return new Map(
    (data ?? []).map((p) => [p.id as string, (p.full_name as string | null) ?? (p.email as string | null)]),
  )
}

// Everything hanging off one workout. 'pending' rows are excluded everywhere: they are
// abandoned uploads whose object may never have landed, and showing the trainer a video
// that will not play is worse than showing nothing.
export async function getFormVideosForAssignment(
  db: Db,
  assignmentId: string,
): Promise<FormVideoRow[]> {
  const { data } = await db
    .from('form_videos')
    .select(
      'id, client_id, assignment_id, template_item_id, exercise_name, storage_path, status, client_note, trainer_note, reviewed_at, created_at',
    )
    .eq('assignment_id', assignmentId)
    .neq('status', 'pending')
    .order('created_at', { ascending: true })

  const rows = (data ?? []) as Raw[]
  return hydrate(db, rows, await nameMap(db, rows.map((r) => r.client_id)))
}

// The trainer's queue: sent, not yet answered. RLS scopes it to their tenant.
export async function getPendingFormVideos(db: Db, tenantId: string): Promise<FormVideoRow[]> {
  const { data } = await db
    .from('form_videos')
    .select(
      'id, client_id, assignment_id, template_item_id, exercise_name, storage_path, status, client_note, trainer_note, reviewed_at, created_at',
    )
    .eq('tenant_id', tenantId)
    .eq('status', 'submitted')
    .order('created_at', { ascending: true })
    .limit(20)

  const rows = (data ?? []) as Raw[]
  return hydrate(db, rows, await nameMap(db, rows.map((r) => r.client_id)))
}
