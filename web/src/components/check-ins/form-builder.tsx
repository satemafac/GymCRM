'use client'

import { useActionState, useState } from 'react'
import { ChevronRightIcon, PlusIcon } from '@heroicons/react/24/outline'
import {
  addQuestion,
  createForm,
  deleteForm,
  removeQuestion,
  type ActionState,
} from '@/app/actions/check-ins'
import { Input, Label, MiniSubmit, SubmitButton, Select, selectClass } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useActionSuccess } from '@/lib/use-action-success'
import { useConfirmSubmit } from '@/lib/use-confirm-submit'
import type { FormRow, QuestionRow, QuestionType } from '@/lib/check-in-data'

const TYPE_LABEL: Record<QuestionType, string> = {
  text: 'Text',
  number: 'Number',
  scale: 'Scale',
  yes_no: 'Yes / no',
  photo: 'Photo',
}

function NewForm() {
  const [state, action] = useActionState<ActionState, FormData>(createForm, undefined)
  useActionRefresh(state)
  const [open, setOpen] = useState(false)
  useActionSuccess(state?.ok, () => setOpen(false))

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98]"
      >
        <PlusIcon className="h-4 w-4" aria-hidden />
        New check-in form
      </button>
    )
  }

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <Label htmlFor="form-name">Form name</Label>
        <Input id="form-name" name="name" placeholder="Weekly check-in" required autoFocus />
      </div>
      <div>
        <Label htmlFor="form-desc">What it&apos;s for (optional)</Label>
        <Input id="form-desc" name="description" placeholder="How last week went" />
      </div>
      <SubmitButton>Create form</SubmitButton>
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

function DeleteForm({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteForm, undefined)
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
        message="The form, its questions and its schedules are removed. Check-ins already submitted keep their answers and replies, but can no longer be filled in."
        confirmLabel="Delete"
        onCancel={gate.cancel}
        onConfirm={gate.confirm}
      />
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  )
}

function RemoveQuestion({ id, prompt }: { id: string; prompt: string }) {
  const [state, action] = useActionState<ActionState, FormData>(removeQuestion, undefined)
  useActionRefresh(state)
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <MiniSubmit className="px-2 text-xs text-muted hover:text-danger">
        <span className="sr-only">Remove question: {prompt}</span>
        <span aria-hidden>Remove</span>
      </MiniSubmit>
    </form>
  )
}

function AddQuestion({ formId }: { formId: string }) {
  const [state, action] = useActionState<ActionState, FormData>(addQuestion, undefined)
  useActionRefresh(state)
  const [type, setType] = useState<QuestionType>('text')
  const [open, setOpen] = useState(false)
  // Keep the panel open between questions — building a form is a run of additions — but
  // reset the type so the next one starts from the common case.
  useActionSuccess(state?.ok, () => setType('text'))

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-muted transition-[transform,color,border-color] duration-100 ease-out hover:border-border-strong hover:text-fg active:scale-[0.98]"
      >
        <PlusIcon className="h-4 w-4" aria-hidden />
        Add question
      </button>
    )
  }

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <input type="hidden" name="formId" value={formId} />

      <div>
        <Label htmlFor={`prompt-${formId}`}>Question</Label>
        <Input
          id={`prompt-${formId}`}
          name="prompt"
          placeholder="How did your nutrition go this week?"
          required
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={`type-${formId}`}>Answer type</Label>
          <Select
            id={`type-${formId}`}
            name="type"
            className={selectClass}
            value={type}
            onChange={(e) => setType(e.target.value as QuestionType)}
          >
            {(Object.keys(TYPE_LABEL) as QuestionType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </Select>
        </div>

        {type === 'scale' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor={`min-${formId}`}>From</Label>
              <Input id={`min-${formId}`} name="min" type="number" defaultValue={1} />
            </div>
            <div>
              <Label htmlFor={`max-${formId}`}>To</Label>
              <Input id={`max-${formId}`} name="max" type="number" defaultValue={10} />
            </div>
          </div>
        )}

        {type === 'number' && (
          <div>
            <Label htmlFor={`unit-${formId}`}>Unit (optional)</Label>
            <Input id={`unit-${formId}`} name="unit" placeholder="lb, hours, glasses" />
          </div>
        )}
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted">
        <input
          type="checkbox"
          name="required"
          className="h-4 w-4 cursor-pointer accent-[var(--color-brand)]"
        />
        Required
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
          Add question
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

export function FormBuilder({
  forms,
  questionsByForm,
}: {
  forms: FormRow[]
  questionsByForm: Record<string, QuestionRow[]>
}) {
  const [openId, setOpenId] = useState<string | null>(null)

  return (
    <div className="space-y-4">
      <NewForm />

      {forms.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
          No check-in forms yet. Create one, then put it on a schedule.
        </p>
      ) : (
        <ul className="space-y-3">
          {forms.map((f) => {
            const isOpen = openId === f.id
            const questions = questionsByForm[f.id] ?? []
            return (
              <li key={f.id} className="rounded-xl border border-border bg-card">
                <div className="flex items-center gap-2 p-4">
                  <button
                    type="button"
                    onClick={() => setOpenId(isOpen ? null : f.id)}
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
                      <span className="block truncate font-medium text-fg">{f.name}</span>
                      <span className="block text-xs tabular-nums text-muted">
                        {f.questionCount} {f.questionCount === 1 ? 'question' : 'questions'}
                        {f.description ? ` · ${f.description}` : ''}
                      </span>
                    </span>
                  </button>
                  <DeleteForm id={f.id} name={f.name} />
                </div>

                {isOpen && (
                  <div className="space-y-3 border-t border-border p-4">
                    {questions.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
                        No questions yet. Add the first one below.
                      </p>
                    ) : (
                      <ol className="space-y-2">
                        {questions.map((q, i) => (
                          <li
                            key={q.id}
                            className="flex items-center gap-2 rounded-lg border border-border bg-elevated px-3 py-2"
                          >
                            <span className="w-5 shrink-0 text-xs tabular-nums text-subtle">
                              {i + 1}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm text-fg">{q.prompt}</span>
                              <span className="block text-xs text-muted">
                                {TYPE_LABEL[q.type]}
                                {q.type === 'scale' && q.config.min != null
                                  ? ` ${q.config.min}–${q.config.max}`
                                  : ''}
                                {q.config.unit ? ` (${q.config.unit})` : ''}
                                {q.required ? ' · required' : ''}
                              </span>
                            </span>
                            <RemoveQuestion id={q.id} prompt={q.prompt} />
                          </li>
                        ))}
                      </ol>
                    )}
                    <AddQuestion formId={f.id} />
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
