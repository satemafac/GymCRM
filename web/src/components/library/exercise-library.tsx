'use client'

import { useActionState, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowTopRightOnSquareIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  VideoCameraIcon,
} from '@heroicons/react/24/outline'
import {
  createExercise,
  setExerciseVideo,
  setExerciseActive,
  type ActionState,
} from '@/app/actions/exercises'
import { Input, Label, MiniSubmit, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn } from '@/lib/utils'
import type { ExerciseRow } from '@/lib/coaching-data'

const ALL = 'All'

function VideoForm({ exercise, onDone }: { exercise: ExerciseRow; onDone: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(setExerciseVideo, undefined)
  useActionRefresh(state)
  return (
    <form action={action} className="mt-2 flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={exercise.id} />
      <div className="min-w-0 flex-1">
        <Label htmlFor={`video-${exercise.id}`}>Demo video link</Label>
        <Input
          id={`video-${exercise.id}`}
          name="videoUrl"
          type="url"
          inputMode="url"
          placeholder="https://youtube.com/watch?v=…"
          defaultValue={exercise.videoUrl ?? ''}
        />
      </div>
      <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Save</MiniSubmit>
      {/* Pre-filled YouTube search rather than true auto-suggest.
          The YouTube Data API would let us list results inline, but it needs an API key,
          and a keyed integration for what is fundamentally "open a search" is a poor trade —
          it adds a secret to rotate, a quota to exhaust, and a failure mode, to save one
          tap. This removes the actual friction: the trainer doesn't type the query or think
          about what to search, just picks a video and pastes the link. */}
      <a
        href={`https://www.youtube.com/results?search_query=${encodeURIComponent(exercise.name + ' exercise form')}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg border border-border px-3 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
      >
        Find on YouTube
        <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" aria-hidden />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
      <button
        type="button"
        onClick={onDone}
        className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
      >
        Cancel
      </button>
      {state?.error && <span className="w-full text-xs text-danger">{state.error}</span>}
    </form>
  )
}

function ArchiveButton({ exercise }: { exercise: ExerciseRow }) {
  const [state, action] = useActionState<ActionState, FormData>(setExerciseActive, undefined)
  useActionRefresh(state)
  return (
    <form action={action}>
      <input type="hidden" name="id" value={exercise.id} />
      <input type="hidden" name="isActive" value={String(!exercise.isActive)} />
      <MiniSubmit className="px-2 text-xs text-muted hover:text-fg">
        {exercise.isActive ? 'Archive' : 'Restore'}
      </MiniSubmit>
    </form>
  )
}

function AddExerciseForm({ categories }: { categories: string[] }) {
  const [state, action] = useActionState<ActionState, FormData>(createExercise, undefined)
  useActionRefresh(state)
  const [open, setOpen] = useState(false)

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
      >
        <PlusIcon className="h-4 w-4" aria-hidden />
        Add exercise
      </button>
    )
  }

  return (
    <form action={action} className="grid gap-3 rounded-xl border border-border bg-elevated p-4 sm:grid-cols-2">
      <div>
        <Label htmlFor="ex-name">Name</Label>
        <Input id="ex-name" name="name" placeholder="SA landmine press" required />
      </div>
      <div>
        <Label htmlFor="ex-cat">Category</Label>
        <select id="ex-cat" name="category" className={selectClass} defaultValue={categories[0]}>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="ex-video">Demo video link (optional)</Label>
        <Input id="ex-video" name="videoUrl" type="url" inputMode="url" placeholder="https://…" />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
          Add exercise
        </MiniSubmit>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
        >
          Cancel
        </button>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
      </div>
    </form>
  )
}

export function ExerciseLibrary({
  exercises,
  categories,
  initialQuery = '',
  initialCategory = ALL,
  initialShowArchived = false,
}: {
  exercises: ExerciseRow[]
  categories: string[]
  /** Read from the URL by the server component, so a return trip lands where you left. */
  initialQuery?: string
  initialCategory?: string
  initialShowArchived?: boolean
}) {
  const [query, setQuery] = useState(initialQuery)
  const [category, setCategory] = useState(initialCategory)
  const [showArchived, setShowArchived] = useState(initialShowArchived)
  const [editingVideo, setEditingVideo] = useState<string | null>(null)

  // "I should make it save your search" — Terrence, 2026-09-07 ¶093, after opening an
  // exercise to add a video and landing back in an unfiltered list of 128.
  //
  // The filter itself stays in React state so typing is instant and offline-safe. The URL is
  // updated through history.replaceState rather than router.replace ON PURPOSE: Next's
  // router would re-run this page's server component on every keystroke, turning a local
  // array filter into a round-trip per character. replaceState writes the address bar and
  // nothing else — but because the history entry now carries the query, opening an exercise
  // and coming Back restores it, which is the whole ask.
  const filterQs = useMemo(() => {
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (category !== ALL) params.set('cat', category)
    if (showArchived) params.set('archived', '1')
    return params.toString()
  }, [query, category, showArchived])

  useEffect(() => {
    window.history.replaceState(null, '', filterQs ? `?${filterQs}` : window.location.pathname)
  }, [filterQs])

  // 128 rows filter instantly in memory — no round-trip per keystroke, and it keeps
  // working offline once this is installed as a PWA.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return exercises.filter((e) => {
      if (!showArchived && !e.isActive) return false
      if (category !== ALL && e.category !== category) return false
      return !q || e.name.toLowerCase().includes(q)
    })
  }, [exercises, query, category, showArchived])

  const byCategory = useMemo(() => {
    const map = new Map<string, ExerciseRow[]>()
    for (const e of visible) {
      const arr = map.get(e.category)
      if (arr) arr.push(e)
      else map.set(e.category, [e])
    }
    return [...map.entries()]
  }, [visible])

  const archivedCount = exercises.filter((e) => !e.isActive).length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <Label htmlFor="ex-search">Search</Label>
          <div className="relative">
            <MagnifyingGlassIcon
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
              aria-hidden
            />
            <Input
              id="ex-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Bench, squat, carry…"
              className="pl-9"
            />
          </div>
        </div>
        <div>
          <Label htmlFor="ex-filter">Category</Label>
          <select
            id="ex-filter"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={cn(selectClass, 'w-auto')}
          >
            {[ALL, ...categories].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          <span className="tabular-nums text-fg">{visible.length}</span> exercise
          {visible.length === 1 ? '' : 's'}
          {query || category !== ALL ? ` of ${exercises.length}` : ''}
        </p>
        <div className="flex items-center gap-3">
          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              {showArchived ? 'Hide' : 'Show'} archived ({archivedCount})
            </button>
          )}
          <AddExerciseForm categories={categories} />
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-border bg-elevated px-4 py-6 text-center text-sm text-muted">
          Nothing matches “{query}”{category !== ALL ? ` in ${category}` : ''}.
        </p>
      ) : (
        <div className="space-y-5">
          {byCategory.map(([cat, items]) => (
            <section key={cat}>
              {/* h2, not h3: the page heading is the h1 and there is no level in between,
                  so h3 made a screen reader announce a level that doesn't exist. Category
                  headings are the second level of this page. */}
              <h2 className="mb-2 text-sm font-medium text-muted">
                {cat}
                <span className="ml-2 tabular-nums text-subtle">{items.length}</span>
              </h2>
              <ul className="space-y-1.5">
                {items.map((e) => (
                  <li
                    key={e.id}
                    className={cn(
                      'rounded-lg border border-border bg-elevated px-3 py-2',
                      !e.isActive && 'opacity-60',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 text-sm text-fg">
                        <Link
                          href={`/dashboard/exercises/${e.id}?from=library${filterQs ? `&${filterQs}` : ''}`}
                          className="truncate underline decoration-border underline-offset-4 transition-colors hover:decoration-brand"
                        >
                          {e.name}
                        </Link>
                        {!e.isActive && (
                          <span className="rounded-full bg-card px-2 py-0.5 text-xs text-muted">
                            archived
                          </span>
                        )}
                        {e.videoUrl && (
                          <a
                            href={e.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1 text-xs text-accent transition-opacity hover:opacity-80"
                          >
                            <VideoCameraIcon className="h-4 w-4" aria-hidden />
                            Demo
                          </a>
                        )}
                      </span>
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingVideo(editingVideo === e.id ? null : e.id)}
                          className="inline-flex min-h-11 cursor-pointer items-center px-2 text-xs text-muted transition-colors hover:text-fg"
                        >
                          {e.videoUrl ? 'Edit video' : 'Add video'}
                        </button>
                        <ArchiveButton exercise={e} />
                      </span>
                    </div>
                    {editingVideo === e.id && (
                      <VideoForm exercise={e} onDone={() => setEditingVideo(null)} />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
