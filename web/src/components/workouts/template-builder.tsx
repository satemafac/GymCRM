'use client'

import { useActionState, useMemo, useState } from 'react'
import { ChevronUpIcon, ChevronDownIcon, PlusIcon } from '@heroicons/react/24/outline'
import {
  addTemplateItem,
  removeTemplateItem,
  moveTemplateItem,
  type ActionState,
} from '@/app/actions/workouts'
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

function RemoveItem({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState<ActionState, FormData>(removeTemplateItem, undefined)
  useActionRefresh(state)
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <MiniSubmit className="px-2 text-xs text-muted hover:text-danger">
        <span className="sr-only">Remove {name}</span>
        <span aria-hidden>Remove</span>
      </MiniSubmit>
    </form>
  )
}

function AddExercise({ templateId, exercises }: { templateId: string; exercises: ExerciseRow[] }) {
  const [state, action] = useActionState<ActionState, FormData>(addTemplateItem, undefined)
  useActionRefresh(state)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  // Clear the search after each add but keep the form open: building a workout is a run of
  // additions, and re-opening the panel between every exercise would be the real friction.
  useActionSuccess(state?.ok, () => setQuery(''))

  // Filtering in memory keeps this instant while the trainer types; the library is small
  // enough that a round-trip per keystroke would be pure latency.
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const active = exercises.filter((e) => e.isActive)
    if (!q) return active.slice(0, 40)
    return active.filter((e) => e.name.toLowerCase().includes(q)).slice(0, 40)
  }, [exercises, query])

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

      <div>
        <Label htmlFor={`ex-${templateId}`}>Exercise</Label>
        <select id={`ex-${templateId}`} name="exerciseId" className={selectClass} required>
          {matches.length === 0 && <option value="">No match — clear the search</option>}
          {matches.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} · {e.category}
            </option>
          ))}
        </select>
      </div>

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
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
          Add to workout
        </MiniSubmit>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
        >
          Done
        </button>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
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
                <div className="flex items-center gap-2">
                  {item.groupLabel && (
                    <span className="shrink-0 rounded bg-brand/15 px-1.5 py-0.5 text-xs font-medium tabular-nums text-brand">
                      {item.groupLabel}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-fg">{item.exerciseName}</span>
                    <span className="block text-xs tabular-nums text-muted">
                      {item.sets}
                      {item.reps ? ` × ${item.reps}` : ''}
                      {item.weight ? ` · ${item.weight}` : ''}
                      {/* Rest belongs here too: the trainer sets it in the form below and
                          would otherwise have no way to see which exercises carry it. */}
                      {item.restSeconds ? ` · ${item.restSeconds}s rest` : ''}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center">
                    <MoveButton id={item.id} direction="up" disabled={i === 0} />
                    <MoveButton id={item.id} direction="down" disabled={i === items.length - 1} />
                    <RemoveItem id={item.id} name={item.exerciseName} />
                  </span>
                </div>
              </li>
            )
          })}
        </ol>
      )}

      <AddExercise templateId={templateId} exercises={exercises} />
    </div>
  )
}
