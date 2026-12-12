import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { channelUrl, mapChannel, mapUploadsPage, mapVideos, uploadsUrl, videosUrl, withoutKey, type CatalogRow } from '@/lib/youtube'
import { suggestVideos, type MatchSource, type MatchVideo, type VideoKind } from '@/lib/video-match'

// O17's two jobs for the cron, both with the service role (lib/supabase/admin):
//
//   1. syncVideoSources — read the channels' uploads into `youtube_videos`. A channel's first
//      read spans several runs (it resumes from `backfill_token`); after that a run reads only
//      the newest page, until it meets a video it already has. Every request costs one quota
//      unit, and a run stops at `maxCalls`.
//   2. suggestVideosForAll — for every studio, match the exercises that need a clip against the
//      catalogue (lib/video-match) and store the best few as pending suggestions. A studio with a
//      channel of its own (O17 step 2, 20261211000001) then has that channel's clips matched
//      against EVERY exercise of theirs with no video, clips already waiting or not: their own
//      demonstration comes first, in the queue as well.
//
// `fetch` is a parameter so verify:video-suggestions:db can drive both against fixture pages,
// with no network and no key.

type Fetch = typeof fetch

export type SyncResult = {
  calls: number
  stored: number
  sources: { handle: string; read: number; done: boolean; error?: string }[]
}

type SourceRow = {
  id: string
  handle: string
  channel_id: string | null
  uploads_playlist: string | null
  backfill_token: string | null
  backfilled_at: string | null
}

const TIMEOUT_MS = 10_000

class YouTubeError extends Error {}

async function getJson(f: Fetch, url: string): Promise<unknown> {
  const res = await f(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' })
  if (!res.ok) {
    // The key travels in the URL; it never goes into an error that might be stored or logged.
    let reason = ''
    try {
      const body = (await res.json()) as { error?: { errors?: { reason?: string }[] } }
      reason = body?.error?.errors?.[0]?.reason ?? ''
    } catch {}
    throw new YouTubeError(`YouTube ${res.status}${reason ? ` ${reason}` : ''} for ${withoutKey(url).replace(/^https:\/\/www\.googleapis\.com\/youtube\/v3/, '')}`)
  }
  return res.json()
}

export async function syncVideoSources({
  admin,
  key,
  fetch: f = fetch,
  maxCalls = 300,
  onlySources,
}: {
  admin: SupabaseClient
  key: string
  fetch?: Fetch
  maxCalls?: number
  /** Read only these channels (the suite's own, leaving the real ones as they are). */
  onlySources?: string[]
}): Promise<SyncResult> {
  const result: SyncResult = { calls: 0, stored: 0, sources: [] }
  let query = admin
    .from('video_sources')
    .select('id, handle, channel_id, uploads_playlist, backfill_token, backfilled_at')
    // A channel never read goes first; then the one read longest ago.
    .order('synced_at', { ascending: true, nullsFirst: true })
    .order('handle')
  if (onlySources) query = query.in('id', onlySources)
  const { data: sources, error } = await query
  if (error) throw new Error(`video_sources: ${error.message}`)

  const call = async (url: string) => {
    result.calls++
    return getJson(f, url)
  }

  for (const s of (sources ?? []) as SourceRow[]) {
    if (result.calls >= maxCalls) break
    const line: SyncResult['sources'][number] = { handle: s.handle, read: 0, done: !!s.backfilled_at }
    result.sources.push(line)
    try {
      let uploads = s.uploads_playlist
      if (!s.channel_id || !uploads) {
        const channel = mapChannel(await call(channelUrl(s.handle, key)))
        if (!channel) throw new YouTubeError(`no channel for ${s.handle}`)
        uploads = channel.uploads
        await admin.from('video_sources').update({ channel_id: channel.channelId, uploads_playlist: channel.uploads }).eq('id', s.id)
      }

      let token: string | null = s.backfilled_at ? null : s.backfill_token
      while (result.calls + 2 <= maxCalls) {
        const page = mapUploadsPage(await call(uploadsUrl(uploads, key, token)))
        let ids = page.videoIds
        let metKnown = false
        if (s.backfilled_at) {
          // Already read in full: only what is new since, newest first, so stop at the first known.
          const { data: known } = await admin.from('youtube_videos').select('id').in('id', ids)
          const have = new Set((known ?? []).map((r) => r.id as string))
          metKnown = ids.some((id) => have.has(id))
          ids = ids.filter((id) => !have.has(id))
        }
        if (ids.length > 0) {
          const rows: CatalogRow[] = mapVideos(await call(videosUrl(ids, key)))
          if (rows.length > 0) {
            const { error: upErr } = await admin.from('youtube_videos').upsert(
              rows.map((r) => ({
                id: r.id,
                source_id: s.id,
                title: r.title,
                published_at: r.publishedAt,
                duration_seconds: r.durationSeconds,
                portrait: r.portrait,
                embeddable: r.embeddable,
                restricted: r.restricted,
                fetched_at: new Date().toISOString(),
              })),
            )
            if (upErr) throw new Error(`youtube_videos: ${upErr.message}`)
            result.stored += rows.length
            line.read += rows.length
          }
        }

        token = page.next
        if (!s.backfilled_at) {
          // Remember where the first read got to, page by page, so a run that stops resumes.
          await admin
            .from('video_sources')
            .update(token ? { backfill_token: token } : { backfill_token: null, backfilled_at: new Date().toISOString() })
            .eq('id', s.id)
          if (!token) {
            line.done = true
            break
          }
        } else if (metKnown || !token) {
          break
        }
      }
      await admin.from('video_sources').update({ synced_at: new Date().toISOString(), last_error: null }).eq('id', s.id)
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      line.error = message
      await admin.from('video_sources').update({ synced_at: new Date().toISOString(), last_error: message.slice(0, 300) }).eq('id', s.id)
      // A quota or key failure will fail every channel the same way: stop spending calls on it.
      if (/ 403 /.test(message) || / 400 /.test(message)) break
    }
  }
  return result
}

// ---- suggestions ------------------------------------------------------------------------------

const READ_PAGE = 1000

/**
 * The usable catalogue, a page at a time (a read stops at 1000 rows without saying so): the shared
 * channels', or with `ownTenant` that studio's own channel's alone.
 */
async function loadCatalogue(admin: SupabaseClient, ownTenant?: string): Promise<{ videos: MatchVideo[]; sources: MatchSource[] }> {
  const base = admin.from('video_sources').select('id, label, prefers')
  const { data: src, error } = await (ownTenant ? base.eq('tenant_id', ownTenant) : base.is('tenant_id', null))
  if (error) throw new Error(`video_sources: ${error.message}`)
  if (!src || src.length === 0) return { videos: [], sources: [] }
  const sources: MatchSource[] = (src ?? []).map((s) => ({ id: s.id as string, label: s.label as string, prefers: (s.prefers ?? []) as VideoKind[] }))
  const videos: MatchVideo[] = []
  for (let from = 0; ; from += READ_PAGE) {
    const { data, error: vErr } = await admin
      .from('youtube_videos')
      .select('id, title, source_id, duration_seconds')
      .eq('embeddable', true)
      .eq('restricted', false)
      .in('source_id', sources.map((s) => s.id))
      .order('id')
      .range(from, from + READ_PAGE - 1)
    if (vErr) throw new Error(`youtube_videos: ${vErr.message}`)
    for (const v of data ?? []) {
      videos.push({ id: v.id as string, title: v.title as string, sourceId: v.source_id as string, durationSeconds: (v.duration_seconds ?? null) as number | null })
    }
    if (!data || data.length < READ_PAGE) break
  }
  return { videos, sources }
}

export type SuggestResult = { tenants: number; exercises: number; suggested: number; failed: string[] }

export async function suggestVideosForAll(admin: SupabaseClient, tenantIds?: string[]): Promise<SuggestResult> {
  const result: SuggestResult = { tenants: 0, exercises: 0, suggested: 0, failed: [] }
  let ids = tenantIds
  if (!ids) {
    const { data, error } = await admin.from('tenants').select('id')
    if (error) throw new Error(`tenants: ${error.message}`)
    ids = (data ?? []).map((t) => t.id as string)
  }

  // Which studios have a channel of their own: read once.
  const { data: owned, error: ownErr } = await admin.from('video_sources').select('tenant_id').not('tenant_id', 'is', null)
  if (ownErr) throw new Error(`video_sources: ${ownErr.message}`)
  const withOwn = new Set((owned ?? []).map((r) => r.tenant_id as string))

  const store = async (tenantId: string, picks: Map<string, { videoId: string; score: number }[]>) => {
    const rows = [...picks.entries()].flatMap(([exerciseId, list]) =>
      list.map((c, i) => ({ tenant_id: tenantId, exercise_id: exerciseId, video_id: c.videoId, rank: i + 1, score: c.score })),
    )
    for (let i = 0; i < rows.length; i += 500) {
      const { error: insErr } = await admin
        .from('exercise_video_suggestions')
        .upsert(rows.slice(i, i + 500), { onConflict: 'exercise_id,video_id', ignoreDuplicates: true })
      if (insErr) return false
      result.suggested += Math.min(500, rows.length - i)
    }
    return true
  }

  let catalogue: Awaited<ReturnType<typeof loadCatalogue>> | null = null
  for (const tenantId of ids) {
    // The shared channels, for exercises with nothing waiting.
    const { data: needing, error } = await admin.rpc('exercises_needing_videos', { _tenant: tenantId })
    if (error) {
      result.failed.push(tenantId)
      continue
    }
    const exercises = (needing ?? []) as { id: string; name: string; category: string; seen: string[] }[]
    if (exercises.length > 0) {
      result.tenants++
      result.exercises += exercises.length
      // Read the catalogue once a run, and only when someone needs it.
      catalogue ??= await loadCatalogue(admin)
      if (catalogue.videos.length > 0) {
        const seen = new Map(exercises.map((e) => [e.id, new Set(e.seen)]))
        if (!(await store(tenantId, suggestVideos(exercises, catalogue.videos, catalogue.sources, seen)))) {
          result.failed.push(tenantId)
          continue
        }
      }
    }

    // The studio's own channel, for every exercise without a video.
    if (!withOwn.has(tenantId)) continue
    const own = await loadCatalogue(admin, tenantId)
    if (own.videos.length === 0) continue
    const { data: open, error: openErr } = await admin.rpc('exercises_open_for_own_channel', { _tenant: tenantId })
    if (openErr) {
      result.failed.push(tenantId)
      continue
    }
    const all = (open ?? []) as { id: string; name: string; category: string; seen: string[] }[]
    const seenAll = new Map(all.map((e) => [e.id, new Set(e.seen)]))
    if (!(await store(tenantId, suggestVideos(all, own.videos, own.sources, seenAll)))) result.failed.push(tenantId)
  }
  return result
}

export type OwnChannelResult = { read: number; suggested: number; error?: string }

/**
 * Read a studio's own channel now and match it, for the trainer who has just added it (rather
 * than leaving him to wait up to six hours for the cron). A small budget: a studio's channel is
 * read in full by the cron's later runs if it is bigger than this.
 */
export async function readOwnChannel(admin: SupabaseClient, key: string, tenantId: string, f: Fetch = fetch): Promise<OwnChannelResult> {
  const { data: src, error } = await admin.from('video_sources').select('id').eq('tenant_id', tenantId).maybeSingle()
  if (error || !src) return { read: 0, suggested: 0, error: 'no channel' }
  const sync = await syncVideoSources({ admin, key, fetch: f, maxCalls: 40, onlySources: [src.id as string] })
  const line = sync.sources[0]
  const suggest = await suggestVideosForAll(admin, [tenantId])
  return { read: sync.stored, suggested: suggest.suggested, ...(line?.error ? { error: line.error } : {}) }
}

