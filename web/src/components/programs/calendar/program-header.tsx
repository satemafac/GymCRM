'use client'

import { useActionState, useState } from 'react'
import { PencilSquareIcon, TrashIcon } from '@heroicons/react/24/outline'
import {
  deleteCalendarProgram,
  updateCalendarProgram,
  type ActionState,
} from '@/app/actions/program-calendar'
import { Input, Label, MiniSubmit } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useActionSuccess } from '@/lib/use-action-success'
import { useConfirmSubmit } from '@/lib/use-confirm-submit'

const quietButton =
  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-muted transition-[transform,color,border-color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'

export function ProgramHeader({
  id,
  title,
  summary,
  weeks,
  workoutCount,
}: {
  id: string
  title: string
  summary: string | null
  weeks: number
  workoutCount: number
}) {
  const [editing, setEditing] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  if (editing) {
    return (
      <RenameProgram
        id={id}
        title={title}
        summary={summary}
        onDone={(m) => {
          setEditing(false)
          if (m) setMessage(m)
        }}
      />
    )
  }

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-2xl font-medium text-fg">{title}</h1>
        <p className="mt-1 text-sm tabular-nums text-muted">
          {`${weeks} ${weeks === 1 ? 'week' : 'weeks'} · ${workoutCount} ${workoutCount === 1 ? 'workout' : 'workouts'}`}
        </p>
        {summary && <p className="mt-2 text-sm text-muted">{summary}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setMessage(null)
            setEditing(true)
          }}
          className={quietButton}
        >
          <PencilSquareIcon className="h-4 w-4" aria-hidden />
          Rename
        </button>
        <DeleteProgram id={id} title={title} />
      </div>
      {message && (
        <p role="status" className="text-sm text-muted">
          {message}
        </p>
      )}
    </div>
  )
}

// Mounted only while renaming, so its success always closes it.
function RenameProgram({
  id,
  title,
  summary,
  onDone,
}: {
  id: string
  title: string
  summary: string | null
  onDone: (message?: string) => void
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateCalendarProgram, undefined)
  useActionRefresh(state)
  useActionSuccess(state?.ok, () => onDone(state?.ok))

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <input type="hidden" name="id" value={id} />
      <div>
        <Label htmlFor="rename-program">Program name</Label>
        <Input id="rename-program" name="title" defaultValue={title} maxLength={120} required autoFocus />
      </div>
      <div>
        <Label htmlFor="rename-summary">Notes for clients (optional)</Label>
        <Input id="rename-summary" name="summary" defaultValue={summary ?? ''} maxLength={500} />
      </div>
      <div className="flex items-center gap-2">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Save</MiniSubmit>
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

function DeleteProgram({ id, title }: { id: string; title: string }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteCalendarProgram, undefined)
  const [formRef, gate] = useConfirmSubmit(true)
  return (
    <form ref={formRef} action={action} onSubmit={gate.onSubmit}>
      <input type="hidden" name="id" value={id} />
      <MiniSubmit className="gap-1.5 border border-border font-normal text-muted hover:border-danger hover:text-danger">
        <TrashIcon className="h-4 w-4" aria-hidden />
        Delete program
      </MiniSubmit>
      <ConfirmDialog
        open={gate.open}
        title={`Delete ${title}?`}
        message="The program and its weeks are removed. Clients already on it keep every workout in their calendar."
        confirmLabel="Delete"
        onCancel={gate.cancel}
        onConfirm={gate.confirm}
      />
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  )
}
