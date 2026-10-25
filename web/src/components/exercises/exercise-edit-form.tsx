'use client'

import { useActionState, useId, useState } from 'react'
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline'
import { updateExercise, type ActionState } from '@/app/actions/exercises'
import { MuscleEditor } from '@/components/exercises/muscle-editor'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn } from '@/lib/utils'
import type { ExerciseRow } from '@/lib/coaching-data'

export type EditableExercise = Pick<
  ExerciseRow,
  'id' | 'name' | 'category' | 'videoUrl' | 'notes' | 'primaryMuscles' | 'secondaryMuscles'
>

const textareaClass =
  'w-full min-h-24 rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand'

/**
 * Every part of an exercise — name, category, demo video, how-to notes and muscle map — in one
 * editor, used wherever an exercise can be edited: the workout builder, each library row and
 * the exercise's own page (O16).
 *
 * Terrence, 2026-10-24: "once a category is set, I cannot change it without deleting and
 * re-adding the entire exercise." Name and category were editable, but only from inside a
 * workout, so an exercise in no workout could not be re-filed at all. One component in all
 * three places means a field added later cannot reach one screen and miss the others.
 *
 * The fields hold their own state. React resets a form once its action has run, refused or not,
 * and the likeliest refusal here — a rename onto a name already in that category — is one only
 * the server can make. With plain defaultValues it wiped the new name, the link and the notes
 * he had just typed (CLAUDE.md, "A refused server action still resets the form").
 *
 * The muscle map keeps its own form and its own Save: it was built as a self-contained editor
 * with a live preview, and folding it in would make one button write two unrelated things.
 */
export function ExerciseEditForm({
  exercise,
  categories,
  inWorkout = false,
  onDone,
}: {
  exercise: EditableExercise
  /** From `categoryOptions(...)` (lib/exercise-categories), as every category picker is. */
  categories: string[]
  /** Inside the workout builder, where "edit" on the row beside it means only that workout. */
  inWorkout?: boolean
  /** Shows a Done / Cancel button that closes the editor. */
  onDone?: () => void
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateExercise, undefined)
  useActionRefresh(state)
  const uid = useId()

  const [name, setName] = useState(exercise.name)
  const [category, setCategory] = useState(exercise.category)
  const [videoUrl, setVideoUrl] = useState(exercise.videoUrl ?? '')
  const [notes, setNotes] = useState(exercise.notes ?? '')

  // Its own category is always a choice. The list is built from the categories in use, so it
  // should already be there — but a controlled select whose value matches no option shows the
  // first option while posting it, which would silently re-file the exercise.
  const options = categories.includes(exercise.category)
    ? categories
    : [...categories, exercise.category]

  // Compared with what is saved, so the close button says what it will do: after a save the
  // props catch up and it reads "Done"; with unsaved typing it reads "Cancel". Trimmed, as the
  // server trims, or a stray trailing space would leave it "unsaved" forever.
  const dirty =
    name.trim() !== exercise.name ||
    category.trim() !== exercise.category ||
    videoUrl.trim() !== (exercise.videoUrl ?? '') ||
    notes.trim() !== (exercise.notes ?? '')

  const youtubeSearch = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${name.trim() || exercise.name} exercise form`,
  )}`

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-3 sm:p-4">
      <form action={action} className="space-y-3">
        <input type="hidden" name="exerciseId" value={exercise.id} />
        {inWorkout ? (
          // Not decoration. On the row this sits inside, "edit" means THIS workout. Here it
          // means every workout that uses the exercise and every client's history, which reads
          // the name through the same row. A trainer renaming "Back squat" to fix a typo wants
          // that; one who thinks he is changing a single workout does not.
          <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">
            These changes apply to <strong className="font-medium">{exercise.name}</strong> in every
            workout that uses it, not just this one.
          </p>
        ) : (
          <p className="text-xs text-subtle">
            Saved changes show in every workout that uses it and in your clients&rsquo; history.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${uid}-name`}>Name</Label>
            <Input
              id={`${uid}-name`}
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={120}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-category`}>Category</Label>
            <Select
              id={`${uid}-category`}
              name="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-describedby={`${uid}-category-help`}
              className={selectClass}
            >
              {options.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            {/* The fear behind deleting and re-adding was losing what hangs off it. Nothing
                does: workouts and logged sets follow the exercise by id. */}
            <p id={`${uid}-category-help`} className="mt-1 text-xs text-subtle">
              Re-filing moves nothing else. Workouts and logged sets keep it.
            </p>
          </div>
        </div>

        <div>
          <Label htmlFor={`${uid}-video`}>Demo video link</Label>
          <div className="flex flex-wrap items-center gap-2">
            {/* His own demos go here. He is filming one per exercise and hosting them as
                UNLISTED YouTube videos — private ones will not play for his clients. */}
            <Input
              id={`${uid}-video`}
              name="videoUrl"
              type="url"
              inputMode="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://youtu.be/…"
              aria-describedby={`${uid}-video-help`}
              className="min-w-0 grow basis-56"
            />
            {/* A pre-filled search rather than a keyed integration: it removes the actual
                friction (what to search for) without a secret, a quota or a failure mode. */}
            <a
              href={youtubeSearch}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border px-3 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              Find on YouTube
              <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
          <p id={`${uid}-video-help`} className="mt-1 text-xs text-subtle">
            Paste a YouTube link. Set your own videos to{' '}
            <strong className="font-medium text-muted">Unlisted</strong>, not Private — private ones
            will not play for clients.
          </p>
        </div>

        <div>
          <Label htmlFor={`${uid}-notes`}>How-to notes (optional)</Label>
          {/* The exercise's own notes, shown on its How to tab — not a workout row's coaching
              note, which belongs to one workout. Nothing could write these before O16. */}
          <textarea
            id={`${uid}-notes`}
            name="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
            placeholder="Set-up, cues, what they should feel."
            aria-describedby={`${uid}-notes-help`}
            className={textareaClass}
          />
          <p id={`${uid}-notes-help`} className="mt-1 text-xs text-subtle">
            Clients see these on the exercise&rsquo;s How to tab.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <MiniSubmit
            className={cn(
              inWorkout
                ? // The workout row's own Save, above, is the primary action there.
                  'border border-border text-fg hover:border-border-strong'
                : 'bg-brand px-4 text-brand-foreground hover:opacity-90',
            )}
          >
            Save exercise
          </MiniSubmit>
          {onDone && (
            <button
              type="button"
              onClick={onDone}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              {dirty ? 'Cancel' : 'Done'}
            </button>
          )}
          {state?.error && (
            <p role="alert" className="text-sm text-danger">
              {state.error}
            </p>
          )}
          {state?.ok && !dirty && (
            <p role="status" className="text-sm text-brand">
              {state.ok}
            </p>
          )}
        </div>
      </form>

      <MuscleEditor
        exerciseId={exercise.id}
        primary={exercise.primaryMuscles}
        secondary={exercise.secondaryMuscles}
        category={category}
      />
    </div>
  )
}
