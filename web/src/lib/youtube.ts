// The YouTube Data API v3, as O17 reads it: a channel by its handle, its uploads a page at a
// time, and the details of those videos. Pure: URL builders and parsers. Fetching and storing
// is `lib/video-sync.ts`.
//
// Why read channels instead of searching (2026-11-12): a search costs 100 of the 10,000 daily
// quota units; a page of 50 uploads costs 1, and the details of those 50 another 1. His six
// channels' whole catalogues cost about one day's quota once, and a few units a day after.
//
// Everything here comes from JSON that a channel owner writes. So an id is used only when it is
// exactly a YouTube id (it becomes a URL, and the URL is fed to the embed allowlist in
// lib/video.ts), and a title is stored as text, trimmed and stripped of control characters. It
// is only ever rendered as text, never as HTML.

export const YT_API = 'https://www.googleapis.com/youtube/v3'

/** A YouTube video id: exactly this alphabet and length. */
export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

/** A YouTube handle as we store it, with its @. */
export const HANDLE = /^@[A-Za-z0-9._-]{3,30}$/

/** Most ids one request may name (playlistItems and videos.list both cap at 50). */
export const PAGE_SIZE = 50

/** Asked for with `part=player` so the embed's own shape says whether it is upright (a Short). */
const PLAYER_MAX_WIDTH = 480

const MAX_TITLE = 300

export function channelUrl(handle: string, key: string): string {
  const u = new URL(`${YT_API}/channels`)
  u.searchParams.set('part', 'contentDetails,snippet')
  u.searchParams.set('forHandle', handle)
  u.searchParams.set('key', key)
  return u.toString()
}

export function uploadsUrl(playlistId: string, key: string, pageToken?: string | null): string {
  const u = new URL(`${YT_API}/playlistItems`)
  u.searchParams.set('part', 'contentDetails')
  u.searchParams.set('playlistId', playlistId)
  u.searchParams.set('maxResults', String(PAGE_SIZE))
  if (pageToken) u.searchParams.set('pageToken', pageToken)
  u.searchParams.set('key', key)
  return u.toString()
}

export function videosUrl(ids: string[], key: string): string {
  const u = new URL(`${YT_API}/videos`)
  u.searchParams.set('part', 'snippet,contentDetails,status,player')
  u.searchParams.set('id', ids.filter((id) => VIDEO_ID.test(id)).slice(0, PAGE_SIZE).join(','))
  u.searchParams.set('maxWidth', String(PLAYER_MAX_WIDTH))
  u.searchParams.set('key', key)
  return u.toString()
}

/** A URL with its key removed, for anything that is logged or stored. */
export function withoutKey(url: string): string {
  try {
    const u = new URL(url)
    u.searchParams.delete('key')
    return u.toString()
  } catch {
    return '(unparseable url)'
  }
}

/** ISO 8601 duration ("PT1M5S", "PT2H", "P0D" for a live stream) in seconds; null if unreadable. */
export function parseIsoDuration(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value)
  if (!m || value === 'P' || value === 'PT') return null
  const [, d, h, min, s] = m.map((x) => (x ? Number(x) : 0))
  return d * 86400 + h * 3600 + min * 60 + s
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)

function cleanTitle(v: unknown): string | null {
  const t = str(v)
  if (!t) return null
  const clean = t.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return clean ? clean.slice(0, MAX_TITLE) : null
}

export type ChannelInfo = { channelId: string; uploads: string; title: string | null }

/** channels.list?forHandle — the channel and its uploads playlist, or null when there is none. */
export function mapChannel(json: unknown): ChannelInfo | null {
  const items = obj(json)?.items
  if (!Array.isArray(items) || items.length === 0) return null
  const item = obj(items[0])
  const channelId = str(item?.id)
  const uploads = str(obj(obj(obj(item?.contentDetails)?.relatedPlaylists))?.uploads)
  if (!channelId || !uploads || !/^[A-Za-z0-9_-]{10,64}$/.test(channelId) || !/^[A-Za-z0-9_-]{10,64}$/.test(uploads)) return null
  return { channelId, uploads, title: cleanTitle(obj(item?.snippet)?.title) }
}

export type UploadsPage = { videoIds: string[]; next: string | null }

/** playlistItems.list — the page's video ids (newest first) and the token for the next page. */
export function mapUploadsPage(json: unknown): UploadsPage {
  const o = obj(json)
  const items = Array.isArray(o?.items) ? o.items : []
  const videoIds = items
    .map((it) => str(obj(obj(it)?.contentDetails)?.videoId))
    .filter((id): id is string => !!id && VIDEO_ID.test(id))
  const next = str(o?.nextPageToken)
  return { videoIds, next: next && /^[A-Za-z0-9_-]{1,200}$/.test(next) ? next : null }
}

export type CatalogRow = {
  id: string
  title: string
  publishedAt: string | null
  durationSeconds: number | null
  portrait: boolean
  embeddable: boolean
  /** Not public, age-restricted, or live: kept out of suggestions. */
  restricted: boolean
}

/** videos.list — one row per video we can use; anything without an id or a title is dropped. */
export function mapVideos(json: unknown): CatalogRow[] {
  const items = obj(json)?.items
  if (!Array.isArray(items)) return []
  const rows: CatalogRow[] = []
  for (const raw of items) {
    const it = obj(raw)
    const id = str(it?.id)
    if (!id || !VIDEO_ID.test(id)) continue
    const snippet = obj(it?.snippet)
    const title = cleanTitle(snippet?.title)
    if (!title) continue
    const details = obj(it?.contentDetails)
    const status = obj(it?.status)
    const player = obj(it?.player)
    const w = Number(player?.embedWidth)
    const h = Number(player?.embedHeight)
    const published = str(snippet?.publishedAt)
    rows.push({
      id,
      title,
      publishedAt: published && !Number.isNaN(Date.parse(published)) ? published : null,
      durationSeconds: parseIsoDuration(details?.duration),
      // The player sized to our width is taller than wide only for an upright video.
      portrait: Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > w,
      embeddable: status?.embeddable !== false,
      restricted:
        status?.privacyStatus !== 'public' ||
        obj(details?.contentRating)?.ytRating === 'ytAgeRestricted' ||
        (snippet?.liveBroadcastContent != null && snippet.liveBroadcastContent !== 'none'),
    })
  }
  return rows
}

/** The link stored on an exercise: a Short as a Short, so the player frames it upright. */
export function videoLink(id: string, portrait: boolean): string {
  if (!VIDEO_ID.test(id)) throw new Error('not a YouTube id')
  return portrait ? `https://youtube.com/shorts/${id}` : `https://youtu.be/${id}`
}

/**
 * A channel's handle from what a trainer pastes: "@name", "name", or a link with the handle in it
 * ("https://youtube.com/@name?si=…", "www.youtube.com/@name/videos", "m.youtube.com/@name"). Null
 * for anything else — a /channel/UC… link or a video link has no handle to read, so the form asks
 * for the one with @ in it.
 */
export function parseChannelHandle(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const text = input.trim()
  if (!text) return null
  let candidate: string | null = null
  if (/^@?[A-Za-z0-9._-]+$/.test(text)) {
    candidate = text.startsWith('@') ? text : `@${text}`
  } else {
    try {
      const u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
      if (!/^(www\.|m\.)?youtube\.com$/i.test(u.hostname)) return null
      const first = u.pathname.split('/').filter(Boolean)[0] ?? ''
      if (first.startsWith('@')) candidate = decodeURIComponent(first)
    } catch {
      return null
    }
  }
  return candidate && HANDLE.test(candidate) ? candidate : null
}
