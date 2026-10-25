'use client'

import { useActionState, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import {
  MagnifyingGlassIcon,
  PencilSquareIcon,
  PlusIcon,
  VideoCameraIcon,
} from '@heroicons/react/24/outline'
import { createExercise, setExerciseActive, type ActionState } from '@/app/actions/exercises'
import { ExerciseEditForm } from '@/components/exercises/exercise-edit-form'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn } from '@/lib/utils'
import type { ExerciseRow } from '@/lib/coaching-data'

const ALL = 'All'

const editButtonId = (id: string) => `edit-exercise-${id}`
const SHOW_MOVED_ID = 'show-moved-exercise'

function matchesFilter(e: ExerciseRow, query: string, category: string, showArchived: boolean) {
  if (!showArchived && !e.isActive) return false
  if (category !== ALL && e.category !== category) return false
  const q = query.trim().toLowerCase()
  return !q || e.name.toLowerCase().includes(q)
}

/** The row whose editor is open, and where it was when it opened. */
type Editing = {
  id: string
  /** The category it was filed under — the section it stays in until the editor closes. */
  category: string
  /** The row before it then (null if it was first), so it keeps its place in the list. */
  afterId: string | null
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
  const [editing, setEditing] = useState<Editing | null>(null)
  // The row just closed somewhere other than where he left it — re-filed under another
  // category, or now outside the search — so the list can say where it went.
  const [moved, setMoved] = useState<{ id: string; from: string } | null>(null)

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

  // An open editor holds its row still. Saving a new category or name re-sorts the list the
  // server sends back, and the row — with the editor he is typing in — would jump to another
  // section, or vanish under a category filter, mid-edit. So until he closes it the row keeps
  // the place and the section it had when he opened it; the move happens on close.
  const placed = useMemo(() => {
    if (!editing) return exercises
    const i = exercises.findIndex((e) => e.id === editing.id)
    if (i < 0) return exercises
    const rest = exercises.filter((e) => e.id !== editing.id)
    const after = editing.afterId ? rest.findIndex((e) => e.id === editing.afterId) : -1
    // The row it followed is always there (exercises are archived, never deleted); if it
    // somehow is not, leave this one where the server put it.
    rest.splice(editing.afterId === null ? 0 : after < 0 ? i : after + 1, 0, exercises[i])
    return rest
  }, [exercises, editing])

  // 128 rows filter instantly in memory — no round-trip per keystroke, and it keeps
  // working offline once this is installed as a PWA. The open row is exempt, as above.
  const visible = useMemo(
    () =>
      placed.filter(
        (e) => e.id === editing?.id || matchesFilter(e, query, category, showArchived),
      ),
    [placed, editing, query, category, showArchived],
  )

  const byCategory = useMemo(() => {
    const map = new Map<string, ExerciseRow[]>()
    for (const e of visible) {
      const key = e.id === editing?.id ? editing.category : e.category
      const arr = map.get(key)
      if (arr) arr.push(e)
      else map.set(key, [e])
    }
    return [...map.entries()]
  }, [visible, editing])

  const archivedCount = exercises.filter((e) => !e.isActive).length
  const movedRow = moved ? exercises.find((e) => e.id === moved.id) : undefined
  const movedOutOfView = !!movedRow && !visible.some((e) => e.id === movedRow.id)

  // Every filter change starts afresh: "Moved from …" describes the view it happened in.
  const filterChange = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setMoved(null)
  }

  const openEditor = (id: string) => {
    const i = exercises.findIndex((e) => e.id === id)
    if (i < 0) return
    // Opening another row closes this one, and a row re-filed while it was open says so.
    const prev = editing && exercises.find((e) => e.id === editing.id)
    setMoved(
      editing && prev && prev.category !== editing.category
        ? { id: editing.id, from: editing.category }
        : null,
    )
    setEditing({ id, category: exercises[i].category, afterId: i > 0 ? exercises[i - 1].id : null })
  }

  // Closing lets the row go where it now belongs, and focus goes with it: to its Edit button
  // in its new section, which also scrolls it into view — or, when the current filter hides
  // it, to a line that says where it went. Without that a re-filed exercise just disappears,
  // which looks exactly like the deletion he was trying to avoid.
  const closeEditor = () => {
    if (!editing) return
    const { id, category: from } = editing
    flushSync(() => setEditing(null))
    const row = exercises.find((e) => e.id === id)
    const button = document.getElementById(editButtonId(id))
    if ((row && row.category !== from) || !button) flushSync(() => setMoved({ id, from }))
    ;(button ?? document.getElementById(SHOW_MOVED_ID))?.focus()
  }

  const showMoved = (row: ExerciseRow) => {
    flushSync(() => {
      setCategory(row.category)
      if (!matchesFilter(row, query, row.category, true)) setQuery('')
      if (!row.isActive) setShowArchived(true)
    })
    document.getElementById(editButtonId(row.id))?.focus()
  }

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
              onChange={(e) => filterChange(setQuery)(e.target.value)}
              placeholder="Bench, squat, carry…"
              className="pl-9"
            />
          </div>
        </div>
        <div>
          <Label htmlFor="ex-filter">Category</Label>
          <Select
            id="ex-filter"
            value={category}
            onChange={(e) => filterChange(setCategory)(e.target.value)}
            className={cn(selectClass, 'w-auto')}
          >
            {[ALL, ...categories].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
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
              onClick={() => filterChange(setShowArchived)(!showArchived)}
              className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              {showArchived ? 'Hide' : 'Show'} archived ({archivedCount})
            </button>
          )}
          <AddExerciseForm categories={categories} />
        </div>
      </div>

      {movedRow && movedOutOfView && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand/40 bg-elevated px-3 py-2"
        >
          <p className="min-w-0 text-sm text-fg">
            {/* Say what actually hides it: a rename can fall out of the search while the
                category filter still matches, and "filed under X" would then be no answer. */}
            {category !== ALL && movedRow.category !== category
              ? `${movedRow.name} is filed under ${movedRow.category}, which this view hides.`
              : !movedRow.isActive && !showArchived
                ? `${movedRow.name} is archived, which this view hides.`
                : `${movedRow.name} no longer matches “${query.trim()}”.`}
          </p>
          <button
            id={SHOW_MOVED_ID}
            type="button"
            onClick={() => showMoved(movedRow)}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg border border-border px-3 text-sm text-fg transition-[transform,border-color] duration-150 hover:border-border-strong active:scale-[0.98]"
          >
            Show it
          </button>
        </div>
      )}

      {visible.length === 0 ? (
        <p className="rounded-xl border border-border bg-elevated px-4 py-6 text-center text-sm text-muted">
          {query.trim()
            ? `Nothing matches “${query.trim()}”${category !== ALL ? ` in ${category}` : ''}.`
            : `Nothing in ${category === ALL ? 'this view' : category}.`}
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
                {items.map((e) => {
                  const isEditing = editing?.id === e.id
                  return (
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
                          {/* One editor per row, for every part of the exercise (O16). It
                              replaced "Add video" / "Edit video", which edited the link and
                              nothing else — the video field is in here too. The spoken name
                              starts with the visible word, so voice control can say "Edit". */}
                          <button
                            id={editButtonId(e.id)}
                            type="button"
                            onClick={() => (isEditing ? closeEditor() : openEditor(e.id))}
                            aria-expanded={isEditing}
                            aria-controls={isEditing ? `exercise-editor-${e.id}` : undefined}
                            className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs text-muted transition-colors hover:text-fg"
                          >
                            <PencilSquareIcon className="h-4 w-4" aria-hidden />
                            Edit
                            <span className="sr-only">{` ${e.name}`}</span>
                          </button>
                          <ArchiveButton exercise={e} />
                        </span>
                      </div>
                      {isEditing && e.category !== editing.category && (
                        <p role="status" className="mt-1 text-xs text-muted">
                          Now filed under <span className="font-medium text-fg">{e.category}</span>
                          {'. It moves there when you close this.'}
                        </p>
                      )}
                      {!isEditing && moved?.id === e.id && moved.from !== e.category && (
                        <p role="status" className="mt-1 text-xs text-brand">
                          {`Moved from ${moved.from}`}
                        </p>
                      )}
                      {isEditing && (
                        <div id={`exercise-editor-${e.id}`} className="mt-2">
                          <ExerciseEditForm
                            exercise={e}
                            categories={categories}
                            onDone={closeEditor}
                          />
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
