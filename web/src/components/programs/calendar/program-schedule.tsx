'use client'

import { useActionState, useState } from 'react'
import {
  ChevronRightIcon,
  DocumentDuplicateIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline'
import {
  addProgramWeek,
  addProgramWorkout,
  removeProgramWeek,
  removeProgramWorkout,
  type ActionState,
} from '@/app/actions/program-calendar'
import { updateTemplate, type ActionState as WorkoutActionState } from '@/app/actions/workouts'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { TemplateBuilder } from '@/components/workouts/template-builder'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useActionSuccess } from '@/lib/use-action-success'
import { useConfirmSubmit } from '@/lib/use-confirm-submit'
import { scheduleGrid } from '@/lib/program-calendar'
import { cn } from '@/lib/utils'
import type { ExerciseRow, TemplateItemRow, TemplateRow } from '@/lib/coaching-data'
import type { ProgramWorkout } from '@/lib/program-calendar-data'

type Shared = {
  programId: string
  library: TemplateRow[]
  exercises: ExerciseRow[]
  itemsByTemplate: Record<string, TemplateItemRow[]>
}

const quietButton =
  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-muted transition-[transform,color,border-color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:cursor-not-allowed disabled:opacity-50'

/**
 * The program as weeks of seven days (O4). Week 1 starts open; the rest open on demand, because
 * twelve weeks of seven rows is a long page on a phone. A week closed still says what is in it.
 */
export function ProgramSchedule({ weeks, workouts, ...shared }: Shared & { weeks: number; workouts: ProgramWorkout[] }) {
  const grid = scheduleGrid(workouts, weeks)
  const [open, setOpen] = useState<Set<number>>(() => new Set([1]))
  const toggle = (w: number) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(w)) next.delete(w)
      else next.add(w)
      return next
    })

  return (
    <div className="space-y-3">
      {grid.map((w) => (
        <WeekCard
          key={w.week}
          {...shared}
          week={w.week}
          days={w.days}
          totalWeeks={weeks}
          open={open.has(w.week)}
          onToggle={() => toggle(w.week)}
        />
      ))}
      <AddWeek programId={shared.programId} after={weeks} disabled={weeks >= 52} />
    </div>
  )
}

function WeekCard({
  week,
  days,
  totalWeeks,
  open,
  onToggle,
  ...shared
}: Shared & {
  week: number
  days: { day: number; workouts: ProgramWorkout[] }[]
  totalWeeks: number
  open: boolean
  onToggle: () => void
}) {
  const all = days.flatMap((d) => d.workouts)
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState<number | null>(null)

  return (
    <section aria-labelledby={`week-${week}`} className="rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/50"
      >
        <ChevronRightIcon
          className={cn('h-4 w-4 shrink-0 text-muted transition-transform duration-200 ease-out', open && 'rotate-90')}
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span id={`week-${week}`} className="block font-medium text-fg">{`Week ${week}`}</span>
          <span className="block truncate text-xs text-muted">
            {all.length === 0
              ? 'Rest week — nothing on it yet'
              : `${all.length} ${all.length === 1 ? 'workout' : 'workouts'} · ${all.map((w) => w.name).join(', ')}`}
          </span>
        </span>
      </button>

      {open && (
        <div className="space-y-1 border-t border-border px-4 py-3">
          {days.map((d) => (
            <div key={d.day}>
              <div className="flex items-start gap-3">
                <span className="w-12 shrink-0 pt-3 text-xs font-medium uppercase tracking-wide text-subtle">
                  {`Day ${d.day}`}
                </span>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 py-0.5">
                  {d.workouts.length === 0 && adding !== d.day && (
                    <span className="py-2.5 text-sm text-subtle">Rest</span>
                  )}
                  {d.workouts.map((w) => (
                    <button
                      key={w.templateId}
                      type="button"
                      onClick={() => setEditing(editing === w.templateId ? null : w.templateId)}
                      aria-expanded={editing === w.templateId}
                      className={cn(
                        'inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-lg border px-3 text-left text-sm transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
                        editing === w.templateId
                          ? 'border-brand/60 bg-brand/10 text-fg'
                          : 'border-border bg-elevated text-fg hover:border-border-strong',
                      )}
                    >
                      <span className="truncate">{w.name}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted">{w.itemCount}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setAdding(adding === d.day ? null : d.day)}
                    aria-expanded={adding === d.day}
                    title="Add a workout"
                    className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elevated hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                  >
                    <PlusIcon className="h-4 w-4" aria-hidden />
                    <span className="sr-only">{`Add a workout to week ${week}, day ${d.day}`}</span>
                  </button>
                </div>
              </div>

              {adding === d.day && (
                <AddWorkout
                  {...shared}
                  week={week}
                  day={d.day}
                  onDone={(templateId) => {
                    setAdding(null)
                    if (templateId) setEditing(templateId)
                  }}
                />
              )}

              {d.workouts
                .filter((w) => w.templateId === editing)
                .map((w) => (
                  <WorkoutEditor key={w.templateId} {...shared} workout={w} onClose={() => setEditing(null)} />
                ))}
            </div>
          ))}

          <WeekActions programId={shared.programId} week={week} totalWeeks={totalWeeks} count={all.length} />
        </div>
      )}
    </section>
  )
}

// Mounted only while open, so each add starts from a fresh action state.
function AddWorkout({
  programId,
  library,
  week,
  day,
  onDone,
}: Shared & { week: number; day: number; onDone: (templateId?: string) => void }) {
  const [state, action] = useActionState<ActionState, FormData>(addProgramWorkout, undefined)
  useActionRefresh(state)
  useActionSuccess(state?.ok, () => onDone(state?.templateId))
  const [source, setSource] = useState(library[0]?.id ?? '')

  return (
    <form action={action} className="mb-2 ml-0 space-y-3 rounded-xl border border-border bg-elevated p-4 sm:ml-[3.75rem]">
      <input type="hidden" name="programId" value={programId} />
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="day" value={day} />
      <div>
        <Label htmlFor={`add-${week}-${day}`}>{`Workout for week ${week}, day ${day}`}</Label>
        <Select
          id={`add-${week}-${day}`}
          name="source"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className={selectClass}
        >
          {library.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
          <option value="">A new, blank workout…</option>
        </Select>
        {source !== '' && (
          <p className="mt-1 text-xs text-subtle">
            The program gets its own copy — changing it here leaves your library workout alone.
          </p>
        )}
      </div>
      {source === '' && (
        <div>
          <Label htmlFor={`name-${week}-${day}`}>Name</Label>
          <Input id={`name-${week}-${day}`} name="name" placeholder="Lower body — strength" maxLength={120} required autoFocus />
        </div>
      )}
      <div className="flex items-center gap-2">
        <MiniSubmit className="bg-brand px-4 text-brand-foreground hover:opacity-90">Add</MiniSubmit>
        <button
          type="button"
          onClick={() => onDone()}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm text-muted transition-colors hover:text-fg"
        >
          Cancel
        </button>
      </div>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
    </form>
  )
}

function WorkoutEditor({
  programId,
  exercises,
  itemsByTemplate,
  workout,
  onClose,
}: Shared & { workout: ProgramWorkout; onClose: () => void }) {
  const [renaming, setRenaming] = useState(false)

  return (
    <div className="mb-2 space-y-3 rounded-xl border border-brand/30 bg-canvas p-4">
      {renaming ? (
        <RenameWorkout workout={workout} onDone={() => setRenaming(false)} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 truncate font-medium text-fg">{workout.name}</p>
          <button type="button" onClick={() => setRenaming(true)} className={quietButton}>
            Rename<span className="sr-only">{` ${workout.name}`}</span>
          </button>
          <RemoveWorkout programId={programId} workout={workout} onRemoved={onClose} />
        </div>
      )}
      {workout.notes && !renaming && <p className="text-sm text-muted">{workout.notes}</p>}
      <TemplateBuilder
        templateId={workout.templateId}
        items={itemsByTemplate[workout.templateId] ?? []}
        exercises={exercises}
      />
      <p className="text-xs text-subtle">
        Changes apply to clients you put on this program from now on. Clients already on it keep
        the copy they were given.
      </p>
    </div>
  )
}

function RenameWorkout({ workout, onDone }: { workout: ProgramWorkout; onDone: () => void }) {
  const [state, action] = useActionState<WorkoutActionState, FormData>(updateTemplate, undefined)
  useActionRefresh(state)
  useActionSuccess(state?.ok, onDone)

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={workout.templateId} />
      <div>
        <Label htmlFor={`rn-${workout.templateId}`}>Workout name</Label>
        <Input id={`rn-${workout.templateId}`} name="name" defaultValue={workout.name} maxLength={120} required autoFocus />
      </div>
      <div>
        <Label htmlFor={`rnn-${workout.templateId}`}>Notes for the client (optional)</Label>
        <Input id={`rnn-${workout.templateId}`} name="notes" defaultValue={workout.notes ?? ''} maxLength={500} />
      </div>
      <div className="flex items-center gap-2">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Save</MiniSubmit>
        <button
          type="button"
          onClick={onDone}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm text-muted transition-colors hover:text-fg"
        >
          Cancel
        </button>
      </div>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
    </form>
  )
}

function RemoveWorkout({
  programId,
  workout,
  onRemoved,
}: {
  programId: string
  workout: ProgramWorkout
  onRemoved: () => void
}) {
  const [state, action] = useActionState<ActionState, FormData>(removeProgramWorkout, undefined)
  useActionRefresh(state)
  useActionSuccess(state?.ok, onRemoved)
  const [formRef, gate] = useConfirmSubmit(true)

  return (
    <form ref={formRef} action={action} onSubmit={gate.onSubmit}>
      <input type="hidden" name="programId" value={programId} />
      <input type="hidden" name="templateId" value={workout.templateId} />
      <MiniSubmit className="gap-1.5 border border-border font-normal text-muted hover:border-danger hover:text-danger">
        <TrashIcon className="h-4 w-4" aria-hidden />
        Remove<span className="sr-only">{` ${workout.name} from this program`}</span>
      </MiniSubmit>
      <ConfirmDialog
        open={gate.open}
        title={`Remove ${workout.name}?`}
        message={`It comes off week ${workout.week}, day ${workout.day}. Clients already on the program keep theirs, and your library is untouched.`}
        confirmLabel="Remove"
        onCancel={gate.cancel}
        onConfirm={gate.confirm}
      />
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  )
}

function WeekActions({
  programId,
  week,
  totalWeeks,
  count,
}: {
  programId: string
  week: number
  totalWeeks: number
  count: number
}) {
  const [repeatState, repeat] = useActionState<ActionState, FormData>(addProgramWeek, undefined)
  const [emptyState, addEmpty] = useActionState<ActionState, FormData>(addProgramWeek, undefined)
  const [removeState, remove] = useActionState<ActionState, FormData>(removeProgramWeek, undefined)
  useActionRefresh(repeatState)
  useActionRefresh(emptyState)
  useActionRefresh(removeState)
  // Only ask when there is something to lose.
  const [formRef, gate] = useConfirmSubmit(count > 0)
  const full = totalWeeks >= 52
  const message = repeatState?.ok ?? emptyState?.ok ?? removeState?.ok
  const error = repeatState?.error ?? emptyState?.error ?? removeState?.error

  return (
    <div className="space-y-2 pt-3">
      <div className="flex flex-wrap gap-2">
        {count > 0 && (
          <form action={repeat}>
            <input type="hidden" name="programId" value={programId} />
            <input type="hidden" name="after" value={week} />
            <input type="hidden" name="copy" value="true" />
            <button type="submit" disabled={full} className={quietButton}>
              <DocumentDuplicateIcon className="h-4 w-4" aria-hidden />
              {`Repeat as week ${week + 1}`}
            </button>
          </form>
        )}
        <form action={addEmpty}>
          <input type="hidden" name="programId" value={programId} />
          <input type="hidden" name="after" value={week} />
          <button type="submit" disabled={full} className={quietButton}>
            <PlusIcon className="h-4 w-4" aria-hidden />
            Empty week after
          </button>
        </form>
        <form ref={formRef} action={remove} onSubmit={gate.onSubmit}>
          <input type="hidden" name="programId" value={programId} />
          <input type="hidden" name="week" value={week} />
          <button
            type="submit"
            disabled={totalWeeks <= 1}
            className={cn(quietButton, 'hover:border-danger hover:text-danger')}
          >
            <TrashIcon className="h-4 w-4" aria-hidden />
            {`Remove week ${week}`}
          </button>
          <ConfirmDialog
            open={gate.open}
            title={`Remove week ${week}?`}
            message={`Its ${count} ${count === 1 ? 'workout comes' : 'workouts come'} off the program, and later weeks move up one. Clients already on it keep theirs.`}
            confirmLabel="Remove week"
            onCancel={gate.cancel}
            onConfirm={gate.confirm}
          />
        </form>
      </div>
      {full && <p className="text-xs text-subtle">A program can run 52 weeks at most.</p>}
      {message && (
        <p role="status" className="text-sm text-muted">
          {message}
        </p>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  )
}

function AddWeek({ programId, after, disabled }: { programId: string; after: number; disabled: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(addProgramWeek, undefined)
  useActionRefresh(state)
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="programId" value={programId} />
      <input type="hidden" name="after" value={after} />
      <button type="submit" disabled={disabled} className={quietButton}>
        <PlusIcon className="h-4 w-4" aria-hidden />
        Add a week
      </button>
      {state?.error && <span className="text-sm text-danger">{state.error}</span>}
    </form>
  )
}
