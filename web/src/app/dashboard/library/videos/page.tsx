import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { TrainingTabs } from '@/components/workouts/training-tabs'
import { OfferAgainButton, VideoSuggestionCard, type SuggestionItem } from '@/components/library/video-suggestion-card'
import { categoryOptions, EXERCISE_CATEGORIES } from '@/lib/exercise-categories'
import { OwnChannelCard, type OwnChannel } from '@/components/library/own-channel'
import { cn } from '@/lib/utils'

const PAGE = 20

// Adding his own channel reads it there and then (a handful of YouTube calls and a match).
export const maxDuration = 60

type Queue = {
  total: number
  by_category: Record<string, number>
  items: SuggestionItem[]
  skipped: { exercise_id: string; name: string; category: string; suggestion_id: string }[]
  skipped_total: number
}

/**
 * Suggested demo videos (O17). Clips from the channels he picked, matched by name to the
 * exercises that have no video, one exercise at a time, best clip first. He watches each one and
 * decides; nothing is attached unseen.
 */
export default async function SuggestedVideosPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; page?: string }>
}) {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) redirect('/dashboard')
  const tenantId = ctx.active.tenant_id

  const sp = await searchParams
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1)
  const category = sp.cat && sp.cat !== 'All' ? sp.cat : null

  const supabase = await createClient()
  const [{ data: queue, error }, { data: sources }, { count: clips }, { data: own }] = await Promise.all([
    supabase.rpc('video_suggestion_queue', {
      _tenant: tenantId,
      _category: category,
      _limit: PAGE,
      _offset: (page - 1) * PAGE,
      _categories: [...EXERCISE_CATEGORIES],
    }),
    supabase.from('video_sources').select('label').is('tenant_id', null).order('label'),
    supabase.from('youtube_videos').select('id', { count: 'exact', head: true }),
    // The studio's own channel (O17 step 2); RLS shows staff their studio's row.
    supabase.from('video_sources').select('id, handle, label, last_error').eq('tenant_id', tenantId).maybeSingle(),
  ])
  const ownClips = own
    ? ((await supabase.from('youtube_videos').select('id', { count: 'exact', head: true }).eq('source_id', own.id)).count ?? 0)
    : 0
  const ownChannel: OwnChannel | null = own
    ? { handle: own.handle as string, label: own.label as string, clips: ownClips, error: (own.last_error as string | null) ?? null }
    : null
  const q = (queue ?? { total: 0, by_category: {}, items: [], skipped: [], skipped_total: 0 }) as Queue
  const all = Object.values(q.by_category).reduce((a, b) => a + b, 0)
  const categories = categoryOptions(Object.keys(q.by_category)).filter((c) => (q.by_category[c] ?? 0) > 0)
  const channels = (sources ?? []).map((s) => s.label as string)
  const pages = Math.max(1, Math.ceil(q.total / PAGE))
  const href = (p: number, cat: string | null) => {
    const params = new URLSearchParams()
    if (cat) params.set('cat', cat)
    if (p > 1) params.set('page', String(p))
    const s = params.toString()
    return `/dashboard/library/videos${s ? `?${s}` : ''}`
  }

  return (
    <>
      <TrainingTabs current="/dashboard/library" />
      <div className="space-y-1">
        <Link href="/dashboard/library" className="text-sm text-muted transition-colors hover:text-fg">
          ← Exercise library
        </Link>
        <h1 className="text-2xl font-medium text-fg">Suggested demo videos</h1>
        <p className="max-w-2xl text-sm text-muted">
          {`Clips from ${ownChannel ? 'your own channel first, then ' : ''}${channels.length ? channels.join(', ') : 'the channels you picked'}, matched by name to exercises that don't have a video yet. Watch each one first: nothing reaches a client until you press "Use this video", and a video you add yourself always takes its place.`}
        </p>
      </div>

      <OwnChannelCard channel={ownChannel} />

      {error ? (
        <p role="alert" className="rounded-lg border border-border p-4 text-sm text-danger">
          The suggestions could not be loaded. Refresh to try again.
        </p>
      ) : all === 0 && q.skipped_total === 0 ? (
        <section className="rounded-2xl border border-dashed border-border px-4 py-10 text-center">
          <h2 className="font-medium text-fg">Nothing to review right now</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            {(clips ?? 0) === 0
              ? 'The channels are read every six hours. Suggestions appear here once the first clips are in.'
              : `${(clips ?? 0).toLocaleString()} clips read so far. New matches appear here as the channels post, and when you add an exercise without a video.`}
          </p>
        </section>
      ) : (
        <>
          {all > 0 && (
            <nav aria-label="Categories" className="flex flex-wrap gap-2">
              {[null, ...categories].map((c) => {
                const active = c === category
                const n = c ? q.by_category[c] : all
                return (
                  <Link
                    key={c ?? 'All'}
                    href={href(1, c)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm transition-[transform,color,border-color] duration-150 active:scale-[0.98]',
                      active ? 'border-brand text-fg' : 'border-border text-muted hover:border-border-strong hover:text-fg',
                    )}
                  >
                    {c ?? 'All'}
                    <span className="tabular-nums text-subtle">{n}</span>
                  </Link>
                )
              })}
            </nav>
          )}

          {q.items.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {q.items.map((item) => (
                <VideoSuggestionCard key={item.suggestion_id} item={item} />
              ))}
            </div>
          ) : all > 0 ? (
            <p className="text-sm text-muted">
              <Link href={href(1, null)} className="underline underline-offset-4">
                See all categories
              </Link>
            </p>
          ) : null}

          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm">
              {page > 1 ? (
                <Link href={href(page - 1, category)} className="inline-flex min-h-11 items-center text-muted hover:text-fg">
                  ← Previous
                </Link>
              ) : (
                <span />
              )}
              <span className="tabular-nums text-subtle">{`Page ${page} of ${pages}`}</span>
              {page < pages ? (
                <Link href={href(page + 1, category)} className="inline-flex min-h-11 items-center text-muted hover:text-fg">
                  Next →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}

          {q.skipped_total > 0 && (
            <details className="rounded-2xl border border-border bg-card p-4">
              <summary className="cursor-pointer text-sm font-medium text-fg">{`Skipped (${q.skipped_total})`}</summary>
              <ul className="mt-3 divide-y divide-border">
                {q.skipped.map((s) => (
                  <li key={s.exercise_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-sm text-fg">
                      {s.name}{' '}
                      <span className="ml-1 text-xs text-subtle">{s.category}</span>
                    </span>
                    <OfferAgainButton suggestionId={s.suggestion_id} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  )
}
