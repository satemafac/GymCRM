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
import { ExerciseEditForm } from '@/components/exercises/exercise-edit-form'
import { Input, Label, MiniSubmit, selectClass, Select } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useActionSuccess } from '@/lib/use-action-success'
import { cn } from '@/lib/utils'
import type { ExerciseRow, TemplateItemRow } from '@/lib/coaching-data'
import { categoryOptions } from '@/lib/exercise-categories'
import { MAX_WINDOW_DAYS, TEMPO_PATTERN, prescriptionParts } from '@/lib/prescription'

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
 * Categories for the pickers: always the library's standard ones, then any custom ones in
 * use. The standard ones are offered even when empty — a trainer filing his first Performance
 * exercise needs "Performance" to be a choice before anything lives there.
 */
function categoriesOf(exercises: ExerciseRow[]): string[] {
  return categoryOptions(exercises.map((e) => e.category))
}

/**
 * His spec's three per-row numbers (O9 step 1): % of the client's max, a target RPE, a tempo.
 * Behind a disclosure because most rows don't use them yet and the form is already five fields
 * on a phone; open from the start on a row that has any. A closed <details> still submits what
 * is inside it — which matters on EditRow, where a field missing from the post would be read as
 * "clear it".
 */
function PrescriptionFields({ id, item }: { id: string; item?: TemplateItemRow }) {
  const has = !!item && (item.intensityPct != null || item.rpe != null || !!item.tempo || item.tier === 'accessory')
  return (
    <details open={has || undefined} className="group rounded-lg border border-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm text-accent transition-opacity hover:opacity-80 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="transition-transform duration-200 group-open:rotate-90">
          ›
        </span>
        Intensity, RPE and tempo
      </summary>
      <div className="space-y-2 px-3 pb-3">
        {/* Two across on a phone, tempo on its own row: three across left each field 59px at
            326px wide (75px at 375), and "3-1-X-0" needs 51px of text plus 26px of padding and
            border — it rendered "3-1-X". Three across from sm up, where there is room. */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor={`pi-${id}`}>% of max</Label>
            <Input
              id={`pi-${id}`}
              name="intensityPct"
              type="number"
              inputMode="decimal"
              min={1}
              max={100}
              step={0.5}
              defaultValue={item?.intensityPct ?? ''}
              placeholder="75"
            />
          </div>
          <div>
            <Label htmlFor={`pr-${id}`}>RPE</Label>
            <Input
              id={`pr-${id}`}
              name="rpe"
              type="number"
              inputMode="decimal"
              min={1}
              max={10}
              step={0.5}
              defaultValue={item?.rpe ?? ''}
              placeholder="8"
            />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <Label htmlFor={`pt-${id}`}>Tempo</Label>
            {/* pattern, so the phone stops a bad tempo before the round trip: a refused action
                resets the form, and would wipe everything typed above it. */}
            <Input
              id={`pt-${id}`}
              name="tempo"
              pattern={TEMPO_PATTERN}
              title="Four counts, like 3-1-X-0 (X for explosive)"
              autoCapitalize="characters"
              defaultValue={item?.tempo ?? ''}
              placeholder="3-1-X-0"
            />
          </div>
        </div>
        {/* O9: a progression runs an accessory row lighter with more reps than the main lifts
            ("10–15% lighter, 2–4 more reps"). Unticked is the main lift the tables are written for. */}
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            name="accessory"
            defaultChecked={item?.tier === 'accessory'}
            className="h-4 w-4 cursor-pointer accent-brand"
          />
          <span>
            <span className="text-fg">Accessory</span>
            {' — when the program progresses, this runs lighter with more reps.'}
          </span>
        </label>
        <p className="text-xs text-subtle">
          {`The client sees % of max as a weight once they've logged the lift in the last ${MAX_WINDOW_DAYS} days. Tempo is seconds lowering, pausing, lifting, pausing; X is explosive.`}
        </p>
      </div>
    </details>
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
          <Select id={`ee-${id}`} name="exerciseId" defaultValue={item.exerciseId} className={selectClass}>
            {[...byCategory.entries()].map(([cat, list]) => (
              <optgroup key={cat} label={cat}>
                {list.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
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
        <PrescriptionFields id={`e-${id}`} item={item} />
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
              {showExercise
                ? 'Hide exercise details'
                : `Edit ${current.name} itself — name, category, video, notes, muscles`}
            </button>
          )}
          {/* On a phone this is the ONLY Remove — the row gives its slot to the name. It
              says "from workout" because it sits beside the exercise's own settings, where
              a bare "Remove" could read as deleting the exercise from the library. */}
          <RemoveItem id={id} name={item.exerciseName} label="Remove from workout" className="ml-auto" />
        </div>
        {showExercise && current && (
          <div className="mt-2">
            {/* The same editor as the library and the exercise's own page (O16), with the
                warning that here, unlike on the row above, it changes every workout. Keyed by
                the exercise: its fields hold their own state, so a swapped exercise must start
                a fresh editor rather than show the last one's name. */}
            <ExerciseEditForm key={current.id} exercise={current} categories={categories} inWorkout />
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
            <Select id={`nc-${templateId}`} name="newCategory" className={selectClass} defaultValue="" required>
              <option value="" disabled>
                Pick a category
              </option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
        </div>
      ) : (
        <div>
          <Label htmlFor={`ex-${templateId}`}>Exercise</Label>
          <Select id={`ex-${templateId}`} name="exerciseId" className={selectClass} required>
            {matches.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {e.category}
              </option>
            ))}
          </Select>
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

      <PrescriptionFields id={`a-${templateId}`} />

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
                          {prescriptionParts(item).map((p) => ` · ${p}`).join('')}
                          {item.tier === 'accessory' ? ' · accessory' : ''}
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
