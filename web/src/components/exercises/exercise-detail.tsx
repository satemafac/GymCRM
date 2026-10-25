'use client'

import { useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { PencilSquareIcon, PlayCircleIcon, TrophyIcon } from '@heroicons/react/24/outline'
import {
  buildSeries,
  METRIC_LABELS,
  METRICS,
  type Metric,
  type Session,
} from '@/lib/exercise-stats'
import { type Muscle, muscleList } from '@/lib/muscles'
import { kgToLb } from '@/lib/units'
import { cn, isSafeExternalUrl } from '@/lib/utils'
import { youtubeEmbed } from '@/lib/video'
import { MuscleMap } from '@/components/exercises/muscle-map'
import { VideoPlayer } from '@/components/exercises/video-player'
import { ExerciseEditForm } from '@/components/exercises/exercise-edit-form'
import { ProgressChart, formatValue } from '@/components/exercises/progress-chart'
import { primaryMuscleLabel } from '@/lib/exercise-categories'

type Tab = 'summary' | 'history' | 'howto'
type Range = '3m' | '1y' | 'all'

const RANGES: { key: Range; label: string; months: number | null }[] = [
  { key: '3m', label: '3 months', months: 3 },
  { key: '1y', label: 'Year', months: 12 },
  { key: 'all', label: 'All time', months: null },
]

/** Plain calendar math on "YYYY-MM-DD" — no Date, so no timezone can shift the cutoff. */
function minusMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const total = y * 12 + (m - 1) - months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  // Clamp for short months: 31 March minus 1 month is 28/29 February, not 3 March.
  const lastDay = new Date(ny, nm, 0).getDate()
  const nd = Math.min(d, lastDay)
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`
}

function longDate(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function setSummary(sets: Session['sets']): string {
  return sets
    .map((s) => {
      const reps = s.reps ?? '—'
      return s.weightKg == null ? `${reps}` : `${reps} × ${kgToLb(s.weightKg)} lb`
    })
    .join(' · ')
}

export function ExerciseDetail({
  exerciseId,
  name,
  category,
  notes,
  videoUrl,
  primaryMuscles,
  secondaryMuscles,
  sessions,
  today,
  whose,
  canEdit,
  categories = [],
}: {
  exerciseId: string
  name: string
  category: string
  notes: string | null
  videoUrl: string | null
  primaryMuscles: Muscle[]
  secondaryMuscles: Muscle[]
  sessions: Session[]
  /** Today in the studio timezone, from the server — keeps range filtering hydration-safe. */
  today: string
  /** Whose history this is: null for "yours", otherwise a client's name (coach view). */
  whose: string | null
  canEdit: boolean
  /** The categories it can be filed under — staff only, for the editor. */
  categories?: string[]
}) {
  const [tab, setTab] = useState<Tab>('summary')
  const [editing, setEditing] = useState(false)
  const [metric, setMetric] = useState<Metric>('heaviest_weight')
  const [range, setRange] = useState<Range>('1y')

  const ranged = useMemo(() => {
    const months = RANGES.find((r) => r.key === range)?.months ?? null
    if (months == null) return sessions
    const cutoff = minusMonths(today, months)
    return sessions.filter((s) => s.day >= cutoff)
  }, [sessions, range, today])

  const series = useMemo(() => buildSeries(ranged, metric), [ranged, metric])
  const allTimeSeries = useMemo(() => buildSeries(sessions, metric), [sessions, metric])
  const latest = series[series.length - 1] ?? null
  const prDays = useMemo(
    () => new Set(allTimeSeries.filter((p) => p.isPr).map((p) => p.day)),
    [allTimeSeries],
  )

  const tabClass = (active: boolean) =>
    cn(
      'relative min-h-11 flex-1 cursor-pointer px-3 text-sm transition-colors',
      active ? 'text-fg' : 'text-muted hover:text-fg',
    )

  const historySessions = useMemo(() => [...sessions].reverse(), [sessions])
  const embed = useMemo(() => youtubeEmbed(videoUrl), [videoUrl])

  // From How to, the editor opens at the top of the page — out of sight on a phone scrolled
  // down to the map — so focus moves into it, which brings it into view (without animation).
  const editFromHowTo = () => {
    flushSync(() => setEditing(true))
    document.getElementById('exercise-editor')?.focus()
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-medium text-fg">{name}</h1>
          {/* The category is always shown now, not only when there is no muscle map: it is
              the thing he most wanted to change (O16), so a re-file has to be visible here. */}
          <p className="mt-0.5 text-sm text-muted">
            {category}
            {primaryMuscles.length > 0 && (
              <>
                {' · '}
                {/* On a stretch the highlighted muscle is the one being LENGTHENED, not
                    worked, so calling it "Primary" reads as a training claim it isn't.
                    Terrence's call on the muscle-map review: "Change it to target area."  */}
                {primaryMuscleLabel(category)}:{' '}
                <span className="text-fg">{muscleList(primaryMuscles)}</span>
              </>
            )}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            aria-expanded={editing}
            aria-controls={editing ? 'exercise-editor' : undefined}
            className={cn(
              'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm transition-[transform,color,border-color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98]',
              editing ? 'border-border-strong text-fg' : 'border-border text-muted',
            )}
          >
            <PencilSquareIcon className="h-4 w-4" aria-hidden />
            Edit
          </button>
        )}
      </div>

      {/* Every part of the exercise, in the same editor as the library and the builder. Here,
          above the tabs, so it is one tap from any of them — and the only editor on the page:
          How to shows the map read-only rather than a second muscle editor beside this one. */}
      {canEdit && editing && (
        <div id="exercise-editor" tabIndex={-1} className="mt-4 rounded-lg">
          <ExerciseEditForm
            key={exerciseId}
            exercise={{
              id: exerciseId,
              name,
              category,
              videoUrl,
              notes,
              primaryMuscles,
              secondaryMuscles,
            }}
            categories={categories}
            onDone={() => setEditing(false)}
          />
        </div>
      )}

      <div
        role="tablist"
        aria-label="Exercise details"
        className="mt-4 flex border-b border-border"
      >
        {(
          [
            ['summary', 'Summary'],
            ['history', 'History'],
            ['howto', 'How to'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={tabClass(tab === key)}
          >
            {label}
            {tab === key && (
              <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" />
            )}
          </button>
        ))}
      </div>

      {tab === 'summary' && (
        <div className="mt-5 space-y-6">
          <MuscleMap primary={primaryMuscles} secondary={secondaryMuscles} />

          <section className="rounded-2xl border border-border bg-card p-4">
            <header className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-wide text-subtle">
                  {METRIC_LABELS[metric]}
                  {whose ? ` · ${whose}` : ''}
                </p>
                <p className="mt-0.5 text-xl font-medium tabular-nums text-fg">
                  {latest ? formatValue(latest.value, metric) : '—'}
                  {latest && (
                    <span className="ml-2 text-sm font-normal text-muted">
                      {longDate(latest.day)}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex gap-1">
                {RANGES.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setRange(r.key)}
                    aria-pressed={range === r.key}
                    className={cn(
                      'min-h-11 cursor-pointer rounded-lg px-2.5 text-xs transition-colors',
                      range === r.key
                        ? 'bg-elevated text-fg'
                        : 'text-muted hover:text-fg',
                    )}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </header>

            <div className="mt-3">
              <ProgressChart points={series} metric={metric} />
            </div>

            <div className="-mx-4 mt-3 overflow-x-auto px-4">
              <div className="flex w-max gap-2">
                {METRICS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMetric(m)}
                    aria-pressed={metric === m}
                    className={cn(
                      'min-h-11 shrink-0 cursor-pointer rounded-full border px-3 text-xs transition-[transform,background-color,border-color] duration-100 ease-out active:scale-[0.97]',
                      metric === m
                        ? 'border-brand bg-brand text-brand-foreground'
                        : 'border-border bg-elevated text-muted hover:border-border-strong hover:text-fg',
                    )}
                  >
                    {METRIC_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}

      {tab === 'history' && (
        <div className="mt-5">
          {historySessions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-subtle">
              {whose ? `${whose} hasn't` : "You haven't"} logged this exercise yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {historySessions.map((s) => (
                <li
                  key={s.day}
                  className="rounded-lg border border-border bg-elevated px-4 py-3"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm text-fg">{longDate(s.day)}</span>
                    {prDays.has(s.day) && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">
                        <TrophyIcon className="h-3 w-3" aria-hidden />
                        PR
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm tabular-nums text-muted">{setSummary(s.sets)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === 'howto' && (
        <div className="mt-5 space-y-4">
          {/* Read-only for everyone now. Staff used to get the muscle editor here; it moved
              into Edit, above, with the rest of the exercise, so the page never carries two
              editors for one map. How to is still where he is looking when he thinks "that
              mapping is wrong", so the button at the end of the tab opens that one editor. */}
          <MuscleMap primary={primaryMuscles} secondary={secondaryMuscles} />

          {notes && <p className="whitespace-pre-wrap text-sm text-fg">{notes}</p>}

          {/* Three cases, and the middle one is the point of the allowlist. A YouTube link
              plays here. A safe link we do NOT recognise still gets an anchor — we will put
              a host we know inside an iframe and nothing else. Anything unsafe gets neither. */}
          {embed ? (
            <VideoPlayer video={embed} href={videoUrl!} />
          ) : videoUrl && isSafeExternalUrl(videoUrl) ? (
            <a
              href={videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm text-fg transition-colors hover:border-border-strong"
            >
              <PlayCircleIcon className="h-5 w-5 text-brand" aria-hidden />
              Watch the demo
            </a>
          ) : (
            !notes && (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-subtle">
                {canEdit
                  ? 'No how-to notes or demo video yet.'
                  : 'The muscle map above shows what this movement works. Ask your trainer if you want a demo.'}
              </p>
            )
          )}

          {canEdit && (
            <button
              type="button"
              onClick={editFromHowTo}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-4 text-sm text-muted transition-[transform,color,border-color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98]"
            >
              <PencilSquareIcon className="h-4 w-4" aria-hidden />
              Edit muscle map, notes and video
            </button>
          )}
        </div>
      )}
    </div>
  )
}
