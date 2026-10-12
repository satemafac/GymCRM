'use client'

import { useActionState, useState } from 'react'
import {
  ChevronRightIcon,
  DocumentDuplicateIcon,
  PencilSquareIcon,
  PlusIcon,
} from '@heroicons/react/24/outline'
import {
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  updateTemplate,
  type ActionState,
} from '@/app/actions/workouts'
import { Input, Label, MiniSubmit, SubmitButton } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useActionSuccess } from '@/lib/use-action-success'
import { useConfirmSubmit } from '@/lib/use-confirm-submit'
import { TemplateBuilder } from './template-builder'
import type { ExerciseRow, TemplateItemRow, TemplateRow } from '@/lib/coaching-data'

function NewTemplate() {
  const [state, action] = useActionState<ActionState, FormData>(createTemplate, undefined)
  useActionRefresh(state)
  const [open, setOpen] = useState(false)
  // Collapse once the workout exists — leaving the form open with the name still in it
  // reads as "that didn't work" and invites a duplicate.
  useActionSuccess(state?.ok, () => setOpen(false))

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98]"
      >
        <PlusIcon className="h-4 w-4" aria-hidden />
        New workout
      </button>
    )
  }

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <Label htmlFor="tpl-name">Workout name</Label>
        <Input id="tpl-name" name="name" placeholder="Upper body — strength" required autoFocus />
      </div>
      <div>
        <Label htmlFor="tpl-notes">Notes for the client (optional)</Label>
        <Input id="tpl-notes" name="notes" placeholder="Warm up 5 min before set one" />
      </div>
      <SubmitButton>Create workout</SubmitButton>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center text-sm text-muted transition-colors hover:text-fg"
      >
        Cancel
      </button>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
    </form>
  )
}

function DeleteTemplate({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteTemplate, undefined)
  useActionRefresh(state)
  const [formRef, gate] = useConfirmSubmit(true)

  return (
    <form ref={formRef} action={action} onSubmit={gate.onSubmit}>
      <input type="hidden" name="id" value={id} />
      <MiniSubmit className="border border-border text-muted hover:border-danger hover:text-danger">
        Delete
      </MiniSubmit>
      <ConfirmDialog
        open={gate.open}
        title={`Delete ${name}?`}
        message="The workout and its exercises are removed. Workouts already assigned to clients keep their name and history."
        confirmLabel="Delete"
        onCancel={gate.cancel}
        onConfirm={gate.confirm}
      />
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  )
}

const toolClass =
  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-muted transition-[transform,color,border-color] duration-150 hover:border-border-strong hover:text-fg active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'

// Mounted only while renaming, so every rename starts from a fresh action state and its
// success always closes the form.
function RenameTemplate({
  template,
  onDone,
}: {
  template: TemplateRow
  onDone: (message?: string) => void
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateTemplate, undefined)
  useActionRefresh(state)
  useActionSuccess(state?.ok, () => onDone(state?.ok))

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-elevated p-4">
      <input type="hidden" name="id" value={template.id} />
      <div>
        <Label htmlFor={`rename-${template.id}`}>Workout name</Label>
        <Input
          id={`rename-${template.id}`}
          name="name"
          defaultValue={template.name}
          maxLength={120}
          required
          autoFocus
        />
      </div>
      <div>
        <Label htmlFor={`renote-${template.id}`}>Notes for the client (optional)</Label>
        <Input
          id={`renote-${template.id}`}
          name="notes"
          defaultValue={template.notes ?? ''}
          maxLength={500}
        />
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

function DuplicateTemplate({
  template,
  onCopied,
}: {
  template: TemplateRow
  onCopied: (message: string) => void
}) {
  const [state, action] = useActionState<ActionState, FormData>(duplicateTemplate, undefined)
  useActionRefresh(state)
  useActionSuccess(state?.ok, () => state?.ok && onCopied(state.ok))

  return (
    <form action={action}>
      <input type="hidden" name="id" value={template.id} />
      <MiniSubmit className="gap-1.5 border border-border font-normal text-muted hover:border-border-strong hover:text-fg">
        <DocumentDuplicateIcon className="h-4 w-4" aria-hidden />
        Duplicate<span className="sr-only">{` ${template.name}`}</span>
      </MiniSubmit>
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  )
}

// Rename and Duplicate, at the top of an open workout. Inside the panel rather than on the
// row: the row already carries the name and Delete, and at 375px a third control there
// squeezes the name down to a few letters.
function TemplateTools({ template }: { template: TemplateRow }) {
  const [renaming, setRenaming] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  if (renaming) {
    return (
      <RenameTemplate
        template={template}
        onDone={(m) => {
          setRenaming(false)
          if (m) setMessage(m)
        }}
      />
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          setMessage(null)
          setRenaming(true)
        }}
        className={toolClass}
      >
        <PencilSquareIcon className="h-4 w-4" aria-hidden />
        Rename<span className="sr-only">{` ${template.name}`}</span>
      </button>
      <DuplicateTemplate template={template} onCopied={setMessage} />
      {message && (
        <p role="status" className="w-full text-sm text-muted">
          {message}
        </p>
      )}
    </div>
  )
}

export function TemplateList({
  templates,
  exercises,
  itemsByTemplate,
}: {
  templates: TemplateRow[]
  exercises: ExerciseRow[]
  itemsByTemplate: Record<string, TemplateItemRow[]>
}) {
  const [openId, setOpenId] = useState<string | null>(null)

  return (
    <div className="space-y-4">
      <NewTemplate />

      {templates.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
          No workouts yet. Create one, then add exercises from your library.
        </p>
      ) : (
        <ul className="space-y-3">
          {templates.map((t) => {
            const isOpen = openId === t.id
            return (
              <li key={t.id} className="rounded-xl border border-border bg-card">
                <div className="flex items-center gap-2 p-4">
                  <button
                    type="button"
                    onClick={() => setOpenId(isOpen ? null : t.id)}
                    aria-expanded={isOpen}
                    className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                  >
                    <ChevronRightIcon
                      className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ease-out ${
                        isOpen ? 'rotate-90' : ''
                      }`}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-fg">{t.name}</span>
                      <span className="block text-xs tabular-nums text-muted">
                        {t.itemCount} {t.itemCount === 1 ? 'exercise' : 'exercises'}
                        {t.notes ? ` · ${t.notes}` : ''}
                      </span>
                    </span>
                  </button>
                  <DeleteTemplate id={t.id} name={t.name} />
                </div>

                {isOpen && (
                  <div className="space-y-4 border-t border-border p-4">
                    <TemplateTools template={t} />
                    <TemplateBuilder
                      templateId={t.id}
                      items={itemsByTemplate[t.id] ?? []}
                      exercises={exercises}
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
