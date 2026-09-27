'use client'

import { useActionState, useMemo, useState } from 'react'
import { ChevronUpIcon, ChevronDownIcon, PencilSquareIcon, PlusIcon } from '@heroicons/react/24/outline'
import {
  addTemplateItem,
  addNewExerciseToTemplate,
  removeTemplateItem,
  moveTemplateItem,
  updateTemplateItem,
  type ActionState,
} from '@/app/actions/workouts'
import { updateExercise } from '@/app/actions/exercises'
import { MuscleEditor } from '@/components/exercises/muscle-editor'
import { Input, Label, MiniSubmit, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useActionSuccess } from '@/lib/use-action-success'
import { cn } from '@/lib/utils'
import type { ExerciseRow, TemplateItemRow } from '@/lib/coaching-data'

// A1/A2-style pairing, the way the trainer already writes supersets on paper. The SET is
// identified by the letter, not the whole label: A1 and A2 are two exercises in one
// superset, so they must read as a pair — comparing full labels would never match.
function groupOf(item: TemplateItemRow) {
  const label = item.groupLabel?.trim()
  if (!label) return null
  return label.match(/^[A-Za-z]+/)?.[0].toUpperCase() ?? label.toUpperCase()
}

function MoveButton({
  id,
  direction,
  disabled,
}: {
  id: string
  direction: 'up' | 'down'
  disabled: boolean
}) {
  const [state, action] = useActionState<ActionState, FormData>(moveTemplateItem, undefined)
  useActionRefresh(state)
  const Icon = direction === 'up' ? ChevronUpIcon : ChevronDownIcon
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="direction" value={direction} />
      <button
        type="submit"
        disabled={disabled}
        aria-label={direction === 'up' ? 'Move up' : 'Move down'}
        className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-muted transition-[transform,color] duration-100 ease-out hover:text-fg active:scale-90 disabled:cursor-not-allowed disabled:opacity-30"
      >
        <Icon className="h-4 w-4" aria-hidden />
      </button>
    </form>
  )
}

function RemoveItem({
  id,
  name,
  label = 'Remove',
  className,
}: {
  id: string
  name: string
  label?: string
  className?: string
}) {
  const [state, action] = useActionState<ActionState, FormData>(removeTemplateItem, undefined)
  useActionRefresh(state)
  return (
    <form action={action} className={className}>
      <input type="hidden" name="id" value={id} />
      {/* The spoken name STARTS with the visible words — "Remove from workout: Goblet squat"
          — so someone using voice control can say what they see. */}
      <MiniSubmit className="px-2 text-xs text-muted hover:text-danger">
        {label}
        <span className="sr-only">: {name}</span>
      </MiniSubmit>
    </form>
  )
}

/**
 * Categories for the pickers: always all six of the library's own, then any custom ones in
 * use. The six are offered even when empty — a trainer filing his first Cardio exercise needs
 * "Cardio" to be a choice before anything lives there.
 */
const LIBRARY_CATEGORIES = ['Upper Body', 'Lower Body', 'Core', 'Cardio', 'Mobility', 'Stability']
function categoriesOf(exercises: ExerciseRow[]): string[] {
  const custom = [...new Set(exercises.map((e) => e.category))].filter(
    (c) => !LIBRARY_CATEGORIES.includes(c),
  )
  return [...LIBRARY_CATEGORIES, ...custom]
}

/**
 * The exercise itself — its name, category, demo video and muscle map — edited without
 * leaving the workout. Terrence asked for exactly this: "editing exercises directly while
 * adding them to workouts".
 *
 * The warning is not decoration. On the row this sits inside, "edit" means THIS workout. Here
 * it means every workout that uses the exercise and every client's history, which reads the
 * name through the same row. A trainer renaming "Back squat" to fix a typo wants that; one
 * who thinks he is changing a single workout does not, and should be told before he saves.
 */
function ExerciseQuickEdit({
  exercise,
  categories,
}: {
  exercise: ExerciseRow
  categories: string[]
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateExercise, undefined)
  useActionRefresh(state)

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-3">
      <form action={action} className="space-y-3">
        <input type="hidden" name="exerciseId" value={exercise.id} />
        <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">
          These changes apply to <strong className="font-medium">{exercise.name}</strong> in every
          workout that uses it, not just this one.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={`xn-${exercise.id}`}>Name</Label>
            <Input id={`xn-${exercise.id}`} name="name" defaultValue={exercise.name} required maxLength={120} />
          </div>
          <div>
            <Label htmlFor={`xc-${exercise.id}`}>Category</Label>
            <select
              id={`xc-${exercise.id}`}
              name="category"
              defaultValue={exercise.category}
              className={selectClass}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <Label htmlFor={`xv-${exercise.id}`}>Demo video link</Label>
          {/* His own demos go here. He is filming one per exercise and hosting them as
              UNLISTED YouTube videos — private ones will not play for his clients. */}
          <Input
            id={`xv-${exercise.id}`}
            name="videoUrl"
            type="url"
            inputMode="url"
            defaultValue={exercise.videoUrl ?? ''}
            placeholder="https://youtu.be/…"
          />
          <p className="mt-1 text-xs text-subtle">
            Paste a YouTube link. Set your own videos to <strong className="font-medium text-muted">Unlisted</strong>, not Private — private ones will not play for clients.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MiniSubmit className="border border-border text-fg hover:border-border-strong">
            Save exercise
          </MiniSubmit>
          {state?.error && <span className="text-sm text-danger">{state.error}</span>}
          {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
        </div>
      </form>

      {/* Its own form and its own save: the muscle map was already built as a self-contained
          editor with a live preview, and folding it into the form above would make one Save
          button write two unrelated things. */}
      <MuscleEditor
        exerciseId={exercise.id}
        primary={exercise.primaryMuscles}
        secondary={exercise.secondaryMuscles}
        category={exercise.category}
      />
    </div>
  )
}

/**
 * Editing one row in place — the fix for "I would have to delete block one and then redo
 * block one instead of being able to edit the sets, the reps".
 *
 * The row keeps its id and its position, so it stays where he put it and any sets a client
 * already logged against it still point at it.
 */
function EditRow({
  item,
  exercises,
  categories,
  onDone,
}: {
  item: TemplateItemRow
  exercises: ExerciseRow[]
  categories: string[]
  onDone: () => void
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateTemplateItem, undefined)
  useActionRefresh(state)
  useActionSuccess(state?.ok, onDone)
  const [showExercise, setShowExercise] = useState(false)

  const active = exercises.filter((e) => e.isActive || e.id === item.exerciseId)
  const current = exercises.find((e) => e.id === item.exerciseId)

  // Grouped by category: a native select on a phone is a picker wheel, and 128 names in one
  // flat list is a lot of scrolling to find the one you want to swap to.
  const byCategory = new Map<string, ExerciseRow[]>()
  for (const e of active) {
    const list = byCategory.get(e.category)
    if (list) list.push(e)
    else byCategory.set(e.category, [e])
  }
  const id = item.id

  return (
    <div className="space-y-3">
      <form action={action} className="space-y-3">
        <input type="hidden" name="id" value={id} />
        <div>
          <Label htmlFor={`ee-${id}`}>Exercise</Label>
          <select id={`ee-${id}`} name="exerciseId" defaultValue={item.exerciseId} className={selectClass}>
            {[...byCategory.entries()].map(([cat, list]) => (
              <optgroup key={cat} label={cat}>
                {list.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div>
            <Label htmlFor={`es-${id}`}>Sets</Label>
            <Input id={`es-${id}`} name="sets" type="number" inputMode="numeric" min={1} max={20} defaultValue={item.sets} />
          </div>
          <div>
            <Label htmlFor={`er-${id}`}>Reps</Label>
            <Input id={`er-${id}`} name="reps" defaultValue={item.reps ?? ''} placeholder="8-10" />
          </div>
          <div>
            <Label htmlFor={`ew-${id}`}>Weight</Label>
            <Input id={`ew-${id}`} name="weight" defaultValue={item.weight ?? ''} placeholder="bodyweight" />
          </div>
          <div>
            <Label htmlFor={`et-${id}`}>Rest (sec)</Label>
            <Input
              id={`et-${id}`}
              name="restSeconds"
              type="number"
              inputMode="numeric"
              min={0}
              max={600}
              defaultValue={item.restSeconds ?? ''}
              placeholder="90"
            />
          </div>
          <div>
            <Label htmlFor={`eg-${id}`}>Group</Label>
            <Input id={`eg-${id}`} name="groupLabel" defaultValue={item.groupLabel ?? ''} placeholder="A1" />
          </div>
        </div>
        <div>
          <Label htmlFor={`en-${id}`}>Coaching note</Label>
          <Input id={`en-${id}`} name="notes" defaultValue={item.notes ?? ''} placeholder="Pause at the bottom" maxLength={300} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Save</MiniSubmit>
          <button
            type="button"
            onClick={onDone}
            className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
          >
            Cancel
          </button>
          {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        </div>
      </form>

      <div className="border-t border-border pt-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          {current && (
            <button
              type="button"
              onClick={() => setShowExercise((v) => !v)}
              aria-expanded={showExercise}
              className="inline-flex min-h-11 cursor-pointer items-center text-left text-sm text-accent transition-opacity hover:opacity-80"
            >
              {showExercise ? 'Hide exercise details' : `Edit ${current.name} itself — name, video, muscles`}
            </button>
          )}
          {/* On a phone this is the ONLY Remove — the row gives its slot to the name. It
              says "from workout" because it sits beside the exercise's own settings, where
              a bare "Remove" could read as deleting the exercise from the library. */}
          <RemoveItem id={id} name={item.exerciseName} label="Remove from workout" className="ml-auto" />
        </div>
        {showExercise && current && (
          <div className="mt-2">
            <ExerciseQuickEdit exercise={current} categories={categories} />
          </div>
        )}
      </div>
    </div>
  )
}

function AddExercise({
  templateId,
  exercises,
  categories,
}: {
  templateId: string
  exercises: ExerciseRow[]
  categories: string[]
}) {
  const [state, action] = useActionState<ActionState, FormData>(addTemplateItem, undefined)
  const [createState, createAction] = useActionState<ActionState, FormData>(
    addNewExerciseToTemplate,
    undefined,
  )
  useActionRefresh(state)
  useActionRefresh(createState)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  // Clear the search after each add but keep the form open: building a workout is a run of
  // additions, and re-opening the panel between every exercise would be the real friction.
  useActionSuccess(state?.ok, () => setQuery(''))
  useActionSuccess(createState?.ok, () => setQuery(''))

  // Filtering in memory keeps this instant while the trainer types; the library is small
  // enough that a round-trip per keystroke would be pure latency.
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const active = exercises.filter((e) => e.isActive)
    if (!q) return active.slice(0, 40)
    return active.filter((e) => e.name.toLowerCase().includes(q)).slice(0, 40)
  }, [exercises, query])
  // Offer to create only when he has typed something AND nothing matches — an empty search
  // shows the library, it is not a request for a new exercise.
  const creating = matches.length === 0 && query.trim().length > 0

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-muted transition-[transform,color,border-color] duration-100 ease-out hover:border-border-strong hover:text-fg active:scale-[0.98]"
      >
        <PlusIcon className="h-4 w-4" aria-hidden />
        Add exercise
      </button>
    )
  }

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <input type="hidden" name="templateId" value={templateId} />

      <div>
        <Label htmlFor={`q-${templateId}`}>Find an exercise</Label>
        <Input
          id={`q-${templateId}`}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Bench, squat, carry…"
        />
      </div>

      {/* No match used to be a dead end ("No match — clear the search") that sent him out to
          the library and back. Now it is the way to add one. The required <select> is REPLACED
          rather than left empty beside it, because an empty required select would block the
          form from submitting at all. */}
      {creating ? (
        <div className="space-y-3 rounded-lg border border-dashed border-brand/40 p-3">
          <p className="text-sm text-fg">
            {/* {' '}, not a trailing space: this line wraps, and the compiled text lost its
                leading space — it rendered "“Landmine press”isn’t in your library yet." */}
            <span className="font-medium">&ldquo;{query.trim()}&rdquo;</span>{' '}
            isn&rsquo;t in your library yet.
          </p>
          <input type="hidden" name="newName" value={query.trim()} />
          <div>
            <Label htmlFor={`nc-${templateId}`}>Add it under</Label>
            {/* required, so the phone stops him before the round trip: a refused action
                still resets the form, and would wipe the sets and reps he typed below. */}
            <select id={`nc-${templateId}`} name="newCategory" className={selectClass} defaultValue="" required>
              <option value="" disabled>
                Pick a category
              </option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <div>
          <Label htmlFor={`ex-${templateId}`}>Exercise</Label>
          <select id={`ex-${templateId}`} name="exerciseId" className={selectClass} required>
            {matches.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {e.category}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <Label htmlFor={`sets-${templateId}`}>Sets</Label>
          <Input
            id={`sets-${templateId}`}
            name="sets"
            type="number"
            inputMode="numeric"
            min={1}
            defaultValue={3}
          />
        </div>
        <div>
          <Label htmlFor={`reps-${templateId}`}>Reps</Label>
          <Input id={`reps-${templateId}`} name="reps" placeholder="8-10" />
        </div>
        <div>
          <Label htmlFor={`wt-${templateId}`}>Weight</Label>
          <Input id={`wt-${templateId}`} name="weight" placeholder="bodyweight" />
        </div>
        <div>
          <Label htmlFor={`rest-${templateId}`}>Rest (sec)</Label>
          {/* Drives the client's rest timer, which starts itself when they check off a set.
              Left blank means no timer — the prescription simply doesn't mention rest. */}
          <Input
            id={`rest-${templateId}`}
            name="restSeconds"
            type="number"
            inputMode="numeric"
            min={0}
            max={600}
            placeholder="90"
          />
        </div>
        <div>
          <Label htmlFor={`grp-${templateId}`}>Group</Label>
          <Input id={`grp-${templateId}`} name="groupLabel" placeholder="A1" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {creating ? (
          // formAction routes this one button to the create-and-add action, while the sets,
          // reps and rest he has typed above travel with it in the same form.
          <MiniSubmit
            formAction={createAction}
            className="bg-brand text-brand-foreground hover:opacity-90"
          >
            Add to library and workout
          </MiniSubmit>
        ) : (
          <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
            Add to workout
          </MiniSubmit>
        )}
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
        >
          Done
        </button>
        {(creating ? createState : state)?.error && (
          <span className="text-sm text-danger">{(creating ? createState : state)?.error}</span>
        )}
        {createState?.ok && !creating && <span className="text-sm text-brand">{createState.ok}</span>}
      </div>
    </form>
  )
}

export function TemplateBuilder({
  templateId,
  items,
  exercises,
}: {
  templateId: string
  items: TemplateItemRow[]
  exercises: ExerciseRow[]
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const categories = useMemo(() => categoriesOf(exercises), [exercises])
  return (
    <div className="space-y-3">
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
          No exercises yet. Add the first one below.
        </p>
      ) : (
        <ol className="space-y-2">
          {items.map((item, i) => {
            const group = groupOf(item)
            // Consecutive items in the same lettered group are drawn as one joined block,
            // so an A1/A2 superset reads as a pair rather than two unrelated rows.
            const joinedAbove = !!group && group === (i > 0 ? groupOf(items[i - 1]) : null)
            const joinedBelow = !!group && group === (i < items.length - 1 ? groupOf(items[i + 1]) : null)
            return (
              <li
                key={item.id}
                className={cn(
                  'border border-border bg-elevated px-3 py-2',
                  joinedAbove ? '-mt-2 border-t-0' : 'rounded-t-lg',
                  joinedBelow ? '' : 'rounded-b-lg',
                )}
              >
                {editing === item.id ? (
                  <EditRow
                    item={item}
                    exercises={exercises}
                    categories={categories}
                    onDone={() => setEditing(null)}
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    {item.groupLabel && (
                      <span className="shrink-0 rounded bg-brand/15 px-1.5 py-0.5 text-xs font-medium tabular-nums text-brand">
                        {item.groupLabel}
                      </span>
                    )}
                    {/* The row IS the edit button. A fourth 44px control beside ↑ ↓ Remove would
                        squeeze the exercise name further on a 375px phone; the pencil makes the
                        affordance visible, which matters because "I can't find a way to edit
                        it" was the whole complaint. */}
                    <button
                      type="button"
                      onClick={() => setEditing(item.id)}
                      aria-label={`Edit ${item.exerciseName}`}
                      className="group flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                    >
                      <span className="min-w-0 flex-1">
                        {/* Two lines, not one truncated. With ↑ ↓ Remove all inline, a 375px
                            phone left the name 71px — "Goblet s…" — so on a phone Remove
                            lives in the edit panel instead, and long names wrap. */}
                        <span className="line-clamp-2 break-words text-sm leading-snug text-fg">
                          {item.exerciseName}
                        </span>
                        <span className="block text-xs tabular-nums text-muted">
                          {item.sets}
                          {item.reps ? ` × ${item.reps}` : ''}
                          {item.weight ? ` · ${item.weight}` : ''}
                          {/* Rest belongs here too: the trainer sets it in the form below and
                              would otherwise have no way to see which exercises carry it. */}
                          {item.restSeconds ? ` · ${item.restSeconds}s rest` : ''}
                        </span>
                      </span>
                      <PencilSquareIcon
                        className="h-4 w-4 shrink-0 text-subtle transition-colors group-hover:text-fg"
                        aria-hidden
                      />
                    </button>
                    <span className="flex shrink-0 items-center">
                      <MoveButton id={item.id} direction="up" disabled={i === 0} />
                      <MoveButton id={item.id} direction="down" disabled={i === items.length - 1} />
                      <RemoveItem id={item.id} name={item.exerciseName} className="hidden sm:block" />
                    </span>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}

      <AddExercise templateId={templateId} exercises={exercises} categories={categories} />
    </div>
  )
}
