'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircleIcon, PhotoIcon } from '@heroicons/react/24/outline'
import { submitCheckIn, uploadCheckInPhoto, type AnswerInput } from '@/app/actions/check-ins'
import { Input, Label } from '@/components/ui/form'
import type { AnswerRow, QuestionRow } from '@/lib/check-in-data'

type Draft = {
  text: string
  number: string
  bool: boolean | null
  photoPath: string | null
  photoName: string | null
  uploading: boolean
}

// Prefill from whatever was already answered, so revising a submission doesn't mean
// retyping it.
function initialDrafts(questions: QuestionRow[], answers: AnswerRow[]): Record<string, Draft> {
  const byQuestion = new Map(answers.filter((a) => a.questionId).map((a) => [a.questionId!, a]))
  const drafts: Record<string, Draft> = {}
  for (const q of questions) {
    const prior = byQuestion.get(q.id)
    drafts[q.id] = {
      text: prior?.textValue ?? '',
      number: prior?.numberValue != null ? String(prior.numberValue) : '',
      bool: prior?.boolValue ?? null,
      photoPath: prior?.photoPath ?? null,
      photoName: prior?.photoPath ? 'Photo attached' : null,
      uploading: false,
    }
  }
  return drafts
}

export function CheckInForm({
  checkInId,
  questions,
  answers,
  submitted,
}: {
  checkInId: string
  questions: QuestionRow[]
  answers: AnswerRow[]
  /** Already sent. Still editable until the trainer replies — but say so. */
  submitted: boolean
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    initialDrafts(questions, answers),
  )
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function patch(id: string, next: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...next } }))
  }

  async function pickPhoto(question: QuestionRow, file: File | undefined) {
    if (!file) return
    patch(question.id, { uploading: true, photoName: file.name })
    const res = await uploadCheckInPhoto(checkInId, question.id, file)
    if (res.error) {
      setError(res.error)
      patch(question.id, { uploading: false, photoName: null })
      return
    }
    patch(question.id, { uploading: false, photoPath: res.path ?? null })
  }

  function submit() {
    setError(null)

    const payload: AnswerInput[] = []
    for (const [i, q] of questions.entries()) {
      const d = drafts[q.id]
      const base = { questionId: q.id, prompt: q.prompt, type: q.type, position: i }
      switch (q.type) {
        case 'number':
        case 'scale': {
          const n = d.number.trim() ? Number(d.number) : null
          if (q.required && n == null) return setError(`"${q.prompt}" is required.`)
          payload.push({ ...base, numberValue: Number.isFinite(n as number) ? n : null })
          break
        }
        case 'yes_no': {
          if (q.required && d.bool == null) return setError(`"${q.prompt}" is required.`)
          payload.push({ ...base, boolValue: d.bool })
          break
        }
        case 'photo': {
          if (q.required && !d.photoPath) return setError(`"${q.prompt}" needs a photo.`)
          payload.push({ ...base, photoPath: d.photoPath })
          break
        }
        default: {
          if (q.required && !d.text.trim()) return setError(`"${q.prompt}" is required.`)
          payload.push({ ...base, textValue: d.text.trim() || null })
        }
      }
    }

    startTransition(async () => {
      const res = await submitCheckIn(checkInId, payload)
      if (res.error) setError(res.error)
      else router.refresh()
    })
  }

  if (questions.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
        This form has no questions yet.
      </p>
    )
  }

  const uploading = Object.values(drafts).some((d) => d.uploading)

  return (
    <div className="space-y-4">
      {/* Without this the screen looked identical before and after sending, which reads as
          "nothing happened" and invites a second send. It also states the one thing the
          client would otherwise have to guess: they can still change their answers. */}
      {submitted && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-brand"
        >
          <CheckCircleIcon className="h-5 w-5 shrink-0" aria-hidden />
          Sent to your trainer. You can still change your answers until they reply.
        </p>
      )}

      {questions.map((q) => {
        const d = drafts[q.id]
        const id = `q-${q.id}`
        return (
          <div key={q.id} className="rounded-xl border border-border bg-card p-4">
            <Label htmlFor={id}>
              {q.prompt}
              {q.required && (
                <span className="ml-1 text-danger" aria-label="required">
                  *
                </span>
              )}
            </Label>

            {q.type === 'text' && (
              <textarea
                id={id}
                value={d.text}
                onChange={(e) => patch(q.id, { text: e.target.value })}
                rows={3}
                className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
              />
            )}

            {q.type === 'number' && (
              <div className="flex items-center gap-2">
                <Input
                  id={id}
                  type="number"
                  inputMode="decimal"
                  value={d.number}
                  onChange={(e) => patch(q.id, { number: e.target.value })}
                  className="tabular-nums"
                />
                {q.config.unit && <span className="text-sm text-muted">{q.config.unit}</span>}
              </div>
            )}

            {q.type === 'scale' &&
              (() => {
                // An untouched slider used to park at min and display a bold "1", which
                // read as a real answer while actually submitting null — so a client who
                // meant 1 silently lost it, and one who skipped looked like they answered.
                // Unanswered now rests at the midpoint and reads "—", and touching the
                // track anywhere commits a value even if the thumb doesn't move.
                const lo = q.config.min ?? 1
                const hi = q.config.max ?? 10
                const mid = Math.round((lo + hi) / 2)
                const answered = d.number.trim() !== ''
                const commitIfUntouched = () => {
                  if (!answered) patch(q.id, { number: String(mid) })
                }
                return (
                  <>
                    <input
                      id={id}
                      type="range"
                      min={lo}
                      max={hi}
                      value={answered ? d.number : String(mid)}
                      onPointerDown={commitIfUntouched}
                      onKeyDown={commitIfUntouched}
                      onChange={(e) => patch(q.id, { number: e.target.value })}
                      aria-valuetext={answered ? d.number : 'Not answered'}
                      className="w-full cursor-pointer accent-[var(--color-brand)]"
                    />
                    <div className="flex justify-between text-xs tabular-nums text-muted">
                      <span>{lo}</span>
                      <span className={answered ? 'font-medium text-fg' : 'text-subtle'}>
                        {answered ? d.number : '—'}
                      </span>
                      <span>{hi}</span>
                    </div>
                  </>
                )
              })()}

            {q.type === 'yes_no' && (
              <div className="flex gap-2" role="group" aria-labelledby={id}>
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    aria-pressed={d.bool === v}
                    onClick={() => patch(q.id, { bool: v })}
                    className={`inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg border text-sm font-medium transition-[transform,background-color,border-color,color] duration-100 ease-out active:scale-[0.98] ${
                      d.bool === v
                        ? 'border-brand bg-brand text-brand-foreground'
                        : 'border-border text-muted hover:border-border-strong hover:text-fg'
                    }`}
                  >
                    {v ? 'Yes' : 'No'}
                  </button>
                ))}
              </div>
            )}

            {q.type === 'photo' && (
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg">
                <PhotoIcon className="h-5 w-5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  {d.uploading ? 'Uploading…' : (d.photoName ?? 'Choose a photo')}
                </span>
                <input
                  id={id}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => void pickPhoto(q, e.target.files?.[0])}
                />
              </label>
            )}
          </div>
        )
      })}

      {error && <p className="text-sm text-danger">{error}</p>}

      <button
        type="button"
        disabled={pending || uploading}
        onClick={submit}
        className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg bg-brand px-4 font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100"
      >
        {pending
          ? 'Sending…'
          : uploading
            ? 'Waiting for photo…'
            : submitted
              ? 'Update check-in'
              : 'Send check-in'}
      </button>
    </div>
  )
}
