// Suggested demo videos (O17, 20261128000001) — in the database, as the real roles, with the real
// sync and suggestion code (lib/video-sync) driven by a fake YouTube.
//
// What must hold:
//   * the sync reads a channel in pages, resumes where a run stopped, then reads only what is new;
//     a quota error is stored without the key and stops the run;
//   * suggestions go only to active exercises with no video, never a clip that is not a demo,
//     always in the exercise's own studio whatever the writer said, and never twice;
//   * the queue and every decision are staff-only; a client or another studio sees and changes nothing;
//   * accepting fills a BLANK video only (his own wins), frames a Short as a Short, and decides once;
//   * "another" is never offered again; "skip" sets the exercise aside until "offer again";
//   * the catalogue and the cron's own function are written and called by the service role only.
//
// Its studio, logins and channels are its own (vs-<stamp>, @vs-…), swept at the start and in a
// finally; the six real channels are never read or changed. The last assertion compares everyone
// else with how the run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { readOwnChannel, suggestVideosForAll, syncVideoSources } from '../src/lib/video-sync'

config({ path: '.env.local' })

const BASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const admin = createClient(BASE, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const mk = () => createClient(BASE, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean, got?: unknown) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : `   got: ${JSON.stringify(got)}`}`)
}

const PREFIX = 'vs-'
const PASSWORD = 'devpassword123'
const KEY = 'TEST-KEY-never-logged'

async function sweep() {
  await admin.from('video_sources').delete().like('handle', `@${PREFIX}%`)
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    for (const table of ['exercise_video_suggestions', 'exercises', 'tenant_members'] as const) await admin.from(table).delete().eq('tenant_id', t.id)
    await admin.from('tenants').delete().eq('id', t.id)
  }
  const { data: people } = await admin.from('profiles').select('id, auth_user_id').like('email', `${PREFIX}%@untapped.dev`)
  for (const p of people ?? []) {
    if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id as string)
    await admin.from('profiles').delete().eq('id', p.id)
  }
}

async function dbState() {
  const count = async (table: string) => (await admin.from(table).select('*', { count: 'exact', head: true })).count ?? 0
  const out: Record<string, number> = {}
  for (const t of ['tenants', 'profiles', 'exercises', 'video_sources', 'youtube_videos', 'exercise_video_suggestions']) out[t] = await count(t)
  const { data: six } = await admin.from('video_sources').select('handle, channel_id, backfill_token, backfilled_at, synced_at, last_error').is('tenant_id', null).not('handle', 'like', `@${PREFIX}%`).order('handle')
  return JSON.stringify({ out, six })
}

// ---- a fake YouTube -----------------------------------------------------------------------------
type Clip = { id: string; title: string; seconds: number; portrait?: boolean; status?: string }
const id11 = (s: string) => s.padEnd(11, '0').slice(0, 11)

function fakeYouTube(channels: Record<string, { channelId: string; uploads: string; pages: Clip[][] }>) {
  const log: string[] = []
  let failNext: number | null = null
  const clips = new Map<string, Clip>()
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const f = (async (input: string | URL | Request) => {
    const u = new URL(String(input))
    log.push(u.toString())
    if (failNext) {
      const status = failNext
      failNext = null
      return json({ error: { code: status, errors: [{ reason: 'quotaExceeded' }] } }, status)
    }
    if (u.pathname.endsWith('/channels')) {
      const c = channels[u.searchParams.get('forHandle') ?? '']
      return json({ items: c ? [{ id: c.channelId, snippet: { title: 'x' }, contentDetails: { relatedPlaylists: { uploads: c.uploads } } }] : [] })
    }
    if (u.pathname.endsWith('/playlistItems')) {
      const c = Object.values(channels).find((x) => x.uploads === u.searchParams.get('playlistId'))!
      const i = Number((u.searchParams.get('pageToken') ?? 'p0').slice(1))
      const page = c.pages[i] ?? []
      page.forEach((p) => clips.set(p.id, p))
      return json({ items: page.map((p) => ({ contentDetails: { videoId: p.id } })), ...(i + 1 < c.pages.length ? { nextPageToken: `p${i + 1}` } : {}) })
    }
    if (u.pathname.endsWith('/videos')) {
      const ids = (u.searchParams.get('id') ?? '').split(',')
      return json({
        items: ids.map((id) => clips.get(id)).filter(Boolean).map((c) => ({
          id: c!.id,
          snippet: { title: c!.title, publishedAt: '2025-01-01T00:00:00Z', liveBroadcastContent: 'none' },
          contentDetails: { duration: `PT${c!.seconds}S` },
          status: { privacyStatus: c!.status ?? 'public', embeddable: true },
          player: c!.portrait ? { embedWidth: '480', embedHeight: '853' } : { embedWidth: '480', embedHeight: '270' },
        })),
      })
    }
    return json({}, 404)
  }) as typeof fetch
  return { f, log, failWith: (status: number) => (failNext = status) }
}

async function run() {
  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const studio = async (tag: string) => (await admin.from('tenants').insert({ name: `VS ${tag} ${stamp}`, slug: `${PREFIX}${tag}-${stamp}`, policies: {} }).select('id').single()).data!.id as string
    const tenantId = await studio('main')
    const rivalId = await studio('rival')
    const login = async (who: string, role: 'owner' | 'client', tenant = tenantId) => {
      const email = `${PREFIX}${who}-${stamp}@untapped.dev`
      const { data: u, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
      if (error || !u.user) throw new Error(`createUser: ${error?.message}`)
      await admin.from('tenant_members').insert({ tenant_id: tenant, user_id: u.user.id, role, status: 'active' })
      const db = mk()
      await db.auth.signInWithPassword({ email, password: PASSWORD })
      return { db, id: u.user.id }
    }
    const owner = await login('owner', 'owner')
    const client = await login('client', 'client')
    const rival = await login('rival', 'owner', rivalId)

    const ex = async (name: string, extra: Record<string, unknown> = {}, tenant = tenantId) =>
      (await admin.from('exercises').insert({ tenant_id: tenant, name: `${name}`, category: 'Lower Body', ...extra }).select('id').single()).data!.id as string
    const goblet = await ex('Goblet Squat')
    const pushup = await ex('Push-Up', { category: 'Upper Body' })
    const bench = await ex('Bench Press', { video_url: 'https://youtu.be/hisownvide0' })
    const tgu = await ex('Turkish Get-Up')
    const archived = await ex('Walking Lunge', { is_active: false })
    const lunge = await ex('Reverse Lunge')
    const rivalGoblet = await ex('Goblet Squat', {}, rivalId)

    // Two channels of the suite's own, and what they have posted.
    const handleA = `@${PREFIX}a-${stamp}`
    const handleB = `@${PREFIX}b-${stamp}`
    const { data: srcs } = await admin.from('video_sources').insert([
      { handle: handleA, label: 'VS Channel A', prefers: ['free-weight'] },
      { handle: handleB, label: 'VS Channel B', prefers: ['bodyweight'] },
    ]).select('id, handle')
    const srcA = srcs!.find((s) => s.handle === handleA)!.id as string
    const srcB = srcs!.find((s) => s.handle === handleB)!.id as string
    const clip = {
      goblet: { id: id11('gob' + String(stamp).slice(-8)), title: 'Goblet Squat #shorts', seconds: 25, portrait: true },
      workout: { id: id11('wkt' + String(stamp).slice(-8)), title: 'Push-Up Workout', seconds: 60 },
      pushup: { id: id11('psh' + String(stamp).slice(-8)), title: 'How To: Push Up', seconds: 40 },
      pushup2: { id: id11('ps2' + String(stamp).slice(-8)), title: 'Push Ups', seconds: 50 },
      bench: { id: id11('bnc' + String(stamp).slice(-8)), title: 'Bench Press', seconds: 30 },
      jump: { id: id11('jmp' + String(stamp).slice(-8)), title: 'Reverse Lunge', seconds: 20 },
      fresh: { id: id11('new' + String(stamp).slice(-8)), title: 'Reverse Lunge | Exercise Guide', seconds: 45 },
    }
    const yt = fakeYouTube({
      [handleA]: { channelId: `UCvsA${stamp}`, uploads: `UUvsA${stamp}`, pages: [[clip.goblet, clip.workout], [clip.pushup, clip.pushup2, clip.bench]] },
      [handleB]: { channelId: `UCvsB${stamp}`, uploads: `UUvsB${stamp}`, pages: [[clip.jump]] },
    })
    const only = [srcA, srcB]

    // ---- the sync -----------------------------------------------------------------------------------
    const first = await syncVideoSources({ admin, key: KEY, fetch: yt.f, maxCalls: 3, onlySources: only })
    const a1 = (await admin.from('video_sources').select('channel_id, uploads_playlist, backfill_token, backfilled_at').eq('id', srcA).single()).data!
    ok('a run stops at its call budget: channel A found, its first page read, where it stopped remembered',
      first.calls === 3 && first.stored === 2 && a1.channel_id === `UCvsA${stamp}` && a1.backfill_token === 'p1' && a1.backfilled_at === null, { first, a1 })
    const second = await syncVideoSources({ admin, key: KEY, fetch: yt.f, maxCalls: 50, onlySources: only })
    const a2 = (await admin.from('video_sources').select('backfill_token, backfilled_at').eq('id', srcA).single()).data!
    const b2 = (await admin.from('video_sources').select('backfilled_at').eq('id', srcB).single()).data!
    ok('the next run reads the channel never read first, then resumes A at page 2; both are now read in full',
      second.sources[0]?.handle === handleB && second.stored === 4 && a2.backfill_token === null && !!a2.backfilled_at && !!b2.backfilled_at, second)
    const g = (await admin.from('youtube_videos').select('portrait, duration_seconds, source_id').eq('id', clip.goblet.id).single()).data
    ok('the catalogue holds each clip with its length, channel and shape (the Short is upright)', g?.portrait === true && g?.duration_seconds === 25 && g?.source_id === srcA, g)

    // Channel B posts something new; a read in full now reads only that.
    const ytB = fakeYouTube({
      [handleA]: { channelId: `UCvsA${stamp}`, uploads: `UUvsA${stamp}`, pages: [[clip.goblet, clip.workout], [clip.pushup, clip.pushup2, clip.bench]] },
      [handleB]: { channelId: `UCvsB${stamp}`, uploads: `UUvsB${stamp}`, pages: [[clip.fresh, clip.jump]] },
    })
    const third = await syncVideoSources({ admin, key: KEY, fetch: ytB.f, maxCalls: 50, onlySources: only })
    const detailCalls = ytB.log.filter((l) => l.includes('/videos?'))
    ok('once read in full, a run asks only about what is new and stops at the first clip it knows',
      third.stored === 1 && detailCalls.length === 1 && new URL(detailCalls[0]).searchParams.get('id') === clip.fresh.id && ytB.log.filter((l) => l.includes('/playlistItems')).length === 2, { third, detailCalls })

    const ytErr = fakeYouTube({})
    ytErr.failWith(403)
    await admin.from('video_sources').update({ synced_at: null }).in('id', only)
    const failed = await syncVideoSources({ admin, key: KEY, fetch: ytErr.f, maxCalls: 50, onlySources: only })
    const errs = (await admin.from('video_sources').select('last_error').in('id', only)).data ?? []
    ok('a quota error is stored without the key, and the run stops rather than spending calls on the next channel',
      failed.sources.length === 1 && /403 quotaExceeded/.test(failed.sources[0].error ?? '') && errs.every((e) => !String(e.last_error ?? '').includes(KEY)) && ytErr.log.length === 1, { failed, errs })

    // ---- suggestions ---------------------------------------------------------------------------------
    const s1 = await suggestVideosForAll(admin, [tenantId])
    const sug = async () => (await admin.from('exercise_video_suggestions').select('id, tenant_id, exercise_id, video_id, rank, status').eq('tenant_id', tenantId)).data ?? []
    const rows1 = await sug()
    const forEx = (e: string) => rows1.filter((r) => r.exercise_id === e).sort((a, b) => a.rank - b.rank).map((r) => r.video_id)
    ok('Goblet Squat is offered the goblet clip', JSON.stringify(forEx(goblet)) === JSON.stringify([clip.goblet.id]), forEx(goblet))
    ok('Push-Up is offered both demos and never the workout', forEx(pushup).length === 2 && !forEx(pushup).includes(clip.workout.id), forEx(pushup))
    ok('an exercise with his own video, an archived one, or one no clip shows gets nothing', forEx(bench).length === 0 && forEx(archived).length === 0 && forEx(tgu).length === 0)
    ok('only the studio asked for is touched: the rival studio\'s Goblet Squat gets nothing', (await admin.from('exercise_video_suggestions').select('id').eq('exercise_id', rivalGoblet)).data?.length === 0)
    const s2 = await suggestVideosForAll(admin, [tenantId])
    ok('a second run adds nothing: an exercise with a clip waiting is not matched again', s2.suggested === 0 && (await sug()).length === rows1.length, { s1, s2 })
    const forged = await admin.from('exercise_video_suggestions').insert({ tenant_id: rivalId, exercise_id: tgu, video_id: clip.bench.id, rank: 1, score: 0.9 }).select('tenant_id').single()
    ok('a suggestion belongs to its exercise\'s studio whatever the writer said', forged.data?.tenant_id === tenantId, forged)
    await admin.from('exercise_video_suggestions').delete().eq('exercise_id', tgu)

    // ---- who sees the queue ------------------------------------------------------------------------
    const queue = async (db = owner.db) => db.rpc('video_suggestion_queue', { _tenant: tenantId, _limit: 20, _offset: 0 })
    const q1 = await queue()
    const items = (q1.data?.items ?? []) as { exercise_id: string; video_id: string; channel: string; portrait: boolean; waiting: number; suggestion_id: string }[]
    const gobletItem = items.find((i) => i.exercise_id === goblet)
    const pushItem = items.find((i) => i.exercise_id === pushup)
    ok('the trainer\'s queue: one card per exercise, its best clip, with channel, shape and how many wait',
      q1.data?.total === 3 && gobletItem?.channel === 'VS Channel A' && gobletItem?.portrait === true && pushItem?.waiting === 2 && q1.data?.by_category?.['Lower Body'] === 2, q1.data ?? q1.error)
    ok('a client cannot open the queue, nor another studio\'s trainer', !!(await queue(client.db)).error && !!(await queue(rival.db)).error)
    ok('a client sees no suggestion rows; nor does another studio', (await client.db.from('exercise_video_suggestions').select('id')).data?.length === 0 && (await rival.db.from('exercise_video_suggestions').select('id')).data?.length === 0)
    ok('signed out, the catalogue is closed', !!(await mk().from('youtube_videos').select('id').limit(1)).error)

    // ---- decisions ---------------------------------------------------------------------------------
    const accept = (db: typeof owner.db, id: string) => db.rpc('accept_video_suggestion', { _suggestion: id })
    const decide = (db: typeof owner.db, id: string, d: string) => db.rpc('decide_video_suggestion', { _suggestion: id, _decision: d })
    const videoOf = async (e: string) => (await admin.from('exercises').select('video_url').eq('id', e).single()).data?.video_url as string | null
    ok('another studio\'s trainer cannot accept it, nor a client; the exercise stays blank',
      !!(await accept(rival.db, gobletItem!.suggestion_id)).error && !!(await accept(client.db, gobletItem!.suggestion_id)).error && (await videoOf(goblet)) === null)
    const took = await accept(owner.db, gobletItem!.suggestion_id)
    ok('the trainer accepts: the Short is stored as a Short on the exercise', took.data === `https://youtube.com/shorts/${clip.goblet.id}` && (await videoOf(goblet)) === took.data, took)
    ok('…and once: accepting it again is refused', /already been decided/.test((await accept(owner.db, gobletItem!.suggestion_id)).error?.message ?? ''))

    // "Another": this clip is never offered again; the next one moves up.
    await decide(owner.db, pushItem!.suggestion_id, 'another')
    const q2 = (await queue()).data
    const push2 = (q2?.items as typeof items).find((i) => i.exercise_id === pushup)
    ok('"Another" turns that clip down and the next one is shown', !!push2 && push2.video_id !== pushItem!.video_id && push2.waiting === 1, push2)
    await decide(owner.db, push2!.suggestion_id, 'another')
    await suggestVideosForAll(admin, [tenantId])
    ok('with every clip turned down, a new run offers neither again', (await sug()).filter((r) => r.exercise_id === pushup && r.status === 'pending').length === 0)

    // His own video wins, even one added while a clip waits.
    const lungeRow = (await sug()).find((r) => r.exercise_id === lunge && r.status === 'pending')!
    await owner.db.from('exercises').update({ video_url: 'https://youtu.be/hisownlung' }).eq('id', lunge)
    const lost = await accept(owner.db, lungeRow.id)
    ok('his own video wins: accepting a clip for an exercise that has gained one writes nothing', lost.data === null && !lost.error && (await videoOf(lunge)) === 'https://youtu.be/hisownlung', lost)
    await owner.db.from('exercises').update({ video_url: null }).eq('id', lunge)

    // Skip, and offer again.
    await decide(owner.db, lungeRow.id, 'skip')
    const q3 = (await queue()).data
    ok('"Skip for now" sets the exercise aside, listed under Skipped with a way back',
      !(q3?.items as typeof items).some((i) => i.exercise_id === lunge) && q3?.skipped_total === 1 && q3?.skipped?.[0]?.exercise_id === lunge, q3)
    await suggestVideosForAll(admin, [tenantId])
    ok('…and a new run leaves a skipped exercise alone', (await sug()).filter((r) => r.exercise_id === lunge && r.status === 'pending').length === 0)
    await decide(owner.db, q3!.skipped[0].suggestion_id, 'restore')
    ok('"Offer again" puts its clips back', (await sug()).filter((r) => r.exercise_id === lunge && r.status === 'pending').length >= 1)

    // ---- what staff may not do ---------------------------------------------------------------------
    ok('staff change a decision and nothing else: not which clip, not its score',
      !!(await owner.db.from('exercise_video_suggestions').update({ video_id: clip.bench.id }).eq('id', lungeRow.id)).error
      && !!(await owner.db.from('exercise_video_suggestions').update({ score: 9 }).eq('id', lungeRow.id)).error)
    ok('staff cannot write suggestions of their own, or the catalogue, or the channel list',
      !!(await owner.db.from('exercise_video_suggestions').insert({ tenant_id: tenantId, exercise_id: tgu, video_id: clip.bench.id, rank: 1, score: 1 })).error
      && !!(await owner.db.from('youtube_videos').insert({ id: 'zzzzzzzzzzz', source_id: srcA, title: 'x' })).error
      && !!(await owner.db.from('video_sources').update({ label: 'mine' }).eq('id', srcA)).error
      && (await admin.from('video_sources').select('label').eq('id', srcA).single()).data?.label === 'VS Channel A')
    ok('the cron\'s own function is the service role\'s only', !!(await owner.db.rpc('exercises_needing_videos', { _tenant: tenantId })).error && !(await admin.rpc('exercises_needing_videos', { _tenant: tenantId })).error)
    ok('an unknown decision is refused', /unknown decision/.test((await decide(owner.db, lungeRow.id, 'delete')).error?.message ?? ''))

    // ---- the studio's own channel (O17 step 2, 20261211000001) --------------------------------------
    // A second Goblet Squat (under Upper Body), which the shared channel's goblet clip now waits for.
    const goblet2 = await ex('Goblet Squat', { category: 'Upper Body' })
    await suggestVideosForAll(admin, [tenantId, rivalId])
    ok('setup: a shared clip waits for the new Goblet Squat, and for the rival\'s',
      (await sug()).some((r) => r.exercise_id === goblet2 && r.video_id === clip.goblet.id && r.status === 'pending')
      && (await admin.from('exercise_video_suggestions').select('id').eq('exercise_id', rivalGoblet)).data?.length === 1)
    const ownHandle = `@${PREFIX}own-${stamp}`
    const ownClip = {
      goblet: { id: id11('ogb' + String(stamp).slice(-8)), title: 'Goblet Squat', seconds: 150 }, // longer than the shared clip, so it scores lower: only "own first" puts it first
      tgu: { id: id11('otg' + String(stamp).slice(-8)), title: 'Turkish Get-Up', seconds: 40 },
      vlog: { id: id11('ovl' + String(stamp).slice(-8)), title: 'A day at the studio', seconds: 300 },
    }
    const { data: ownSrc, error: ownErr } = await admin.from('video_sources')
      .insert({ tenant_id: tenantId, handle: ownHandle, label: 'VS Studio Own', prefers: [] }).select('id').single()
    const twice = await admin.from('video_sources').insert({ tenant_id: tenantId, handle: `@${PREFIX}own2-${stamp}`, label: 'x', prefers: [] })
    ok('a studio has one channel of its own, never two', !ownErr && !!twice.error, [ownErr?.message, twice.error?.message])
    const srcAChannel = (await admin.from('video_sources').select('channel_id').eq('id', srcA).single()).data!.channel_id as string
    const dup = await admin.from('video_sources').insert({ tenant_id: rivalId, handle: `@${PREFIX}dup-${stamp}`, label: 'x', prefers: [], channel_id: srcAChannel })
    ok('a channel is a source once: another studio cannot add a channel that is already read', !!dup.error && !!srcAChannel, dup.error?.message)
    const ytOwn = fakeYouTube({ [ownHandle]: { channelId: `UCvsO${stamp}`, uploads: `UUvsO${stamp}`, pages: [[ownClip.goblet, ownClip.tgu, ownClip.vlog]] } })
    const before4 = (await sug()).length
    const read = await readOwnChannel(admin, KEY, tenantId, ytOwn.f)
    const rows4 = await sug()
    ok('read at once when he adds it: its clips in, its matches made', read.read === 3 && read.suggested === rows4.length - before4 && read.suggested === 2, { read, before4, after: rows4.length })
    ok('its clip reaches an exercise that already had a shared clip waiting',
      rows4.some((r) => r.exercise_id === goblet2 && r.video_id === ownClip.goblet.id && r.status === 'pending'))
    ok('…and one no shared clip matched; a clip that demonstrates nothing goes nowhere',
      rows4.some((r) => r.exercise_id === tgu && r.video_id === ownClip.tgu.id) && !rows4.some((r) => r.video_id === ownClip.vlog.id))
    const q4 = (await queue()).data
    const g2 = (q4?.items as typeof items).find((i) => i.exercise_id === goblet2)
    ok('in the queue his own clip comes first, under his channel\'s name, the shared one behind it',
      g2?.video_id === ownClip.goblet.id && g2?.channel === 'VS Studio Own' && g2?.waiting === 2, g2)
    // The rival's own Turkish Get-Up has nothing waiting, so a leak of this studio's clips would land there.
    const rivalTgu = await ex('Turkish Get-Up', {}, rivalId)
    await suggestVideosForAll(admin, [tenantId, rivalId])
    const rivalRows = (await admin.from('exercise_video_suggestions').select('exercise_id, video_id').eq('tenant_id', rivalId)).data ?? []
    ok('another studio is never offered its clips, even for an exercise nothing else covers',
      !rivalRows.some((r) => r.video_id === ownClip.goblet.id || r.video_id === ownClip.tgu.id) && !rivalRows.some((r) => r.exercise_id === rivalTgu), rivalRows)
    ok('…nor sees the channel or its clips; the studio\'s own trainer sees both',
      (await rival.db.from('video_sources').select('id').eq('id', ownSrc!.id)).data?.length === 0
      && (await rival.db.from('youtube_videos').select('id').eq('source_id', ownSrc!.id)).data?.length === 0
      && (await owner.db.from('video_sources').select('id').eq('id', ownSrc!.id)).data?.length === 1
      && (await owner.db.from('youtube_videos').select('id').eq('source_id', ownSrc!.id)).data?.length === 3)
    ok('a later run offers none of its clips twice', (await sug()).length === rows4.length)
    ok('the own-channel function is the service role\'s only',
      !!(await owner.db.rpc('exercises_open_for_own_channel', { _tenant: tenantId })).error && !(await admin.rpc('exercises_open_for_own_channel', { _tenant: tenantId })).error)

    // ---- several at once (20261212000001) ------------------------------------------------------------
    const firstsNow = async () =>
      new Map(((((await queue()).data?.items ?? []) as typeof items)).map((i) => [i.exercise_id, i]))
    const before5 = await firstsNow()
    ok('setup: three exercises wait — the new Goblet Squat (Upper Body), Turkish Get-Up and Reverse Lunge',
      before5.has(goblet2) && before5.has(tgu) && before5.has(lunge) && before5.size === 3, [...before5.keys()])
    const acceptMany = (db: typeof owner.db, ids: string[]) => db.rpc('accept_video_suggestions', { _suggestions: ids })
    const acceptAll = (db: typeof owner.db, category: string | null = null) => db.rpc('accept_all_video_suggestions', { _tenant: tenantId, _category: category })
    ok('"Use all" is refused to a client and to another studio\'s trainer, and changes nothing',
      !!(await acceptAll(client.db)).error && !!(await acceptAll(rival.db)).error && (await videoOf(tgu)) === null)
    const rivalMany = await acceptMany(rival.db, [before5.get(lunge)!.suggestion_id])
    ok('another studio\'s trainer ticking this studio\'s clip adds nothing', rivalMany.data === 0 && (await videoOf(lunge)) === null, rivalMany)
    const decidedPush = (await sug()).find((r) => r.exercise_id === pushup && r.status === 'rejected')!
    const many = await acceptMany(owner.db, [before5.get(tgu)!.suggestion_id, decidedPush.id, '00000000-0000-4000-8000-000000000000'])
    ok('the ones he ticked go in; one already decided and one that does not exist are passed over, not fatal',
      many.data === 1 && (await videoOf(tgu))?.endsWith(ownClip.tgu.id) === true, many)
    const upper = await acceptAll(owner.db, 'Upper Body')
    ok('"Use all" in one category adds only that category\'s', upper.data === 1 && (await videoOf(lunge)) === null, upper)
    ok('…and adds the clip its card showed: his own, not the shared one behind it',
      (await videoOf(goblet2))?.endsWith(before5.get(goblet2)!.video_id) === true && before5.get(goblet2)!.video_id === ownClip.goblet.id)
    const rest = await acceptAll(owner.db)
    ok('"Use all" adds every other exercise\'s first clip, and the queue is then empty',
      rest.data === 1 && (await videoOf(lunge))?.endsWith(before5.get(lunge)!.video_id) === true && (await queue()).data?.total === 0, rest)
    ok('a second "Use all" adds nothing', (await acceptAll(owner.db)).data === 0)
  } finally {
    await sweep()
  }
  ok('everyone else — the six real channels included — is as the run found them', (await dbState()) === before)

  console.log(`\n${pass} passed, ${fail} failed`)
  if (fail > 0) process.exit(1)
}

run().catch(async (e) => {
  console.error(e)
  await sweep()
  process.exit(1)
})
