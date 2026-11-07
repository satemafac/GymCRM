'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { CheckIcon, PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import {
  createTask,
  deleteTask,
  setTaskDone,
  updateTask,
  type ActionState,
} from '@/app/actions/tasks'
import { Input, Label, MiniSubmit, selectClass, Select } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useActionSuccess } from '@/lib/use-action-success'
import { cn } from '@/lib/utils'
import type { RosterOption } from '@/lib/roster-data'
import type { TaskRow } from '@/lib/task-data'

// A due date is a calendar date, not an instant — formatted in UTC so no timezone can move it
// to the day before.
function dayLabel(ymd: string, today: string): string {
  if (ymd === today) return 'Today'
  const tomorrow = new Date(`${today}T00:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  if (ymd === tomorrow.toISOString().slice(0, 10)) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${ymd}T00:00:00Z`))
}

// The three fields a task has, shared by adding and editing so the two can never differ.
function TaskFields({
  idPrefix,
  clients,
  task,
}: {
  idPrefix: string
  clients: RosterOption[]
  task?: TaskRow
}) {
  return (
    <>
      <div>
        <Label htmlFor={`${idPrefix}-title`}>Task</Label>
        <Input
          id={`${idPrefix}-title`}
          name="title"
          defaultValue={task?.title}
          placeholder="Send Marcus his new program"
          maxLength={300}
          required
          // Opening either form means you are about to type the task.
          autoFocus
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${idPrefix}-due`}>Due (optional)</Label>
          <Input id={`${idPrefix}-due`} name="dueOn" type="date" defaultValue={task?.dueOn ?? ''} />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-client`}>Client (optional)</Label>
          <Select
            id={`${idPrefix}-client`}
            name="clientId"
            defaultValue={task?.clientId ?? ''}
            className={selectClass}
          >
            <option value="">No client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
      </div>
    </>
  )
}

export function TaskComposer({ clients }: { clients: RosterOption[] }) {
  const [state, action] = useActionState<ActionState, FormData>(createTask, undefined)
  useActionRefresh(state)
  const [open, setOpen] = useState(false)

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <PlusIcon className="h-4 w-4" aria-hidden />
        Add task
      </button>
    )
  }

  // Stays open after adding, so a run of follow-ups is typed one after another. React clears
  // the fields after each successful add; `required` and `maxLength` catch what would otherwise
  // be refused on the server and cleared with them.
  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <TaskFields idPrefix="new-task" clients={clients} />
      <div className="flex items-center gap-2">
        <MiniSubmit className="bg-brand px-4 text-brand-foreground hover:opacity-90">Add task</MiniSubmit>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm text-muted transition-colors hover:text-fg"
        >
          Done adding
        </button>
        {state?.ok && (
          <span role="status" className="text-sm text-muted">
            {state.ok}
          </span>
        )}
      </div>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
    </form>
  )
}

// Mounted only while editing, so each edit starts from a fresh action state.
function TaskEditor({
  task,
  clients,
  onDone,
}: {
  task: TaskRow
  clients: RosterOption[]
  onDone: () => void
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateTask, undefined)
  useActionRefresh(state)
  useActionSuccess(state?.ok, onDone)

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-elevated p-4">
      <input type="hidden" name="id" value={task.id} />
      <TaskFields idPrefix={`edit-${task.id}`} clients={clients} task={task} />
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

function DoneToggle({ task }: { task: TaskRow }) {
  const [state, action] = useActionState<ActionState, FormData>(setTaskDone, undefined)
  useActionRefresh(state)
  const done = !!task.doneAt

  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="id" value={task.id} />
      <input type="hidden" name="done" value={done ? 'false' : 'true'} />
      {/* A 44px target around a 22px circle: easy to hit, quiet to look at. */}
      <button
        type="submit"
        aria-pressed={done}
        className="group -m-2.5 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
      >
        <span
          className={cn(
            'flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 transition-[transform,background-color,border-color] duration-150 group-active:scale-90',
            done ? 'border-brand bg-brand text-brand-foreground' : 'border-border-strong text-transparent group-hover:border-brand',
          )}
          aria-hidden
        >
          <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />
        </span>
        <span className="sr-only">{`${done ? 'Mark not done' : 'Mark done'}: ${task.title}`}</span>
      </button>
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  )
}

function DeleteTask({ task }: { task: TaskRow }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteTask, undefined)
  useActionRefresh(state)
  return (
    <form action={action}>
      <input type="hidden" name="id" value={task.id} />
      <button
        type="submit"
        title="Delete"
        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-subtle transition-colors hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
      >
        <TrashIcon className="h-4 w-4" aria-hidden />
        <span className="sr-only">{`Delete: ${task.title}`}</span>
      </button>
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  )
}

export function TaskItem({
  task,
  clients,
  today,
  overdue,
}: {
  task: TaskRow
  clients: RosterOption[]
  today: string
  overdue: boolean
}) {
  const [editing, setEditing] = useState(false)
  if (editing) {
    return (
      <li>
        <TaskEditor task={task} clients={clients} onDone={() => setEditing(false)} />
      </li>
    )
  }

  const done = !!task.doneAt
  return (
    <li className="flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3">
      <div className="pt-0.5">
        <DoneToggle task={task} />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('break-words text-sm', done ? 'text-subtle line-through' : 'text-fg')}>{task.title}</p>
        {(task.dueOn || task.clientName) && (
          // Inline text, not a flex row: a gap draws the space on screen but leaves "TodayDelina"
          // in the text a screen reader reads and a copy carries (CLAUDE.md, the JSX space trap).
          <p className="mt-0.5 text-xs text-muted">
            {task.dueOn && (
              <span className={cn('tabular-nums', overdue && !done && 'font-medium text-danger')}>
                {overdue && !done ? `Overdue · ${dayLabel(task.dueOn, today)}` : dayLabel(task.dueOn, today)}
              </span>
            )}
            {task.dueOn && task.clientName ? ' · ' : null}
            {task.clientId && task.clientName && (
              <Link
                href={`/dashboard/clients/${task.clientId}`}
                className="text-accent transition-opacity hover:opacity-80"
              >
                {task.clientName}
              </Link>
            )}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        {!done && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            title="Edit"
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-subtle transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          >
            <PencilSquareIcon className="h-4 w-4" aria-hidden />
            <span className="sr-only">{`Edit: ${task.title}`}</span>
          </button>
        )}
        <DeleteTask task={task} />
      </div>
    </li>
  )
}
