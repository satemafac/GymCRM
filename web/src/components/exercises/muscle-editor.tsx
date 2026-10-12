'use client'

import { useActionState, useState } from 'react'
import { setExerciseMuscles, type ActionState } from '@/app/actions/exercises'
import { MUSCLES, muscleLabel, type Muscle } from '@/lib/muscles'
import { MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { cn } from '@/lib/utils'
import { MuscleMap } from '@/components/exercises/muscle-map'
import { primaryMuscleLabel } from '@/lib/exercise-categories'

type Role = 'primary' | 'secondary' | null

/**
 * Editing an exercise's muscle map, in the app instead of on a spreadsheet.
 *
 * Two review rounds have gone out as XLSX and come back as hand-written migrations. He asked
 * for this directly (2026-09-07 ¶100-101), and the third round would have been worse than
 * the first two — the library is now 128 movements and he has opinions about most of them.
 *
 * Each muscle is a three-state control, not two checkbox lists: off → primary → secondary →
 * off. Two lists side by side invite the one state the diagram cannot draw (the same muscle
 * in both), and make "move this from primary to secondary" a two-step edit of two controls.
 * One tap cycles.
 *
 * The map above redraws as you tap, before saving. That is the whole reason to do this in
 * the app rather than on a sheet: the question is always "does that look right", and now the
 * answer is on screen.
 */
export function MuscleEditor({
  exerciseId,
  primary,
  secondary,
  category,
}: {
  exerciseId: string
  primary: Muscle[]
  secondary: Muscle[]
  category: string
}) {
  const [state, action] = useActionState<ActionState, FormData>(setExerciseMuscles, undefined)
  const [open, setOpen] = useState(false)
  const [roles, setRoles] = useState<Record<string, Role>>(() => {
    const next: Record<string, Role> = {}
    for (const m of primary) next[m] = 'primary'
    for (const m of secondary) if (!next[m]) next[m] = 'secondary'
    return next
  })
  useActionRefresh(state)

  const cycle = (m: Muscle) =>
    setRoles((r) => ({
      ...r,
      [m]: r[m] === 'primary' ? 'secondary' : r[m] === 'secondary' ? null : 'primary',
    }))

  const picked = (role: Role) =>
    MUSCLES.filter((m) => roles[m] === role) as Muscle[]
  const nextPrimary = picked('primary')
  const nextSecondary = picked('secondary')

  // On a stretch the highlighted muscle is the one being LENGTHENED, not worked — Terrence's
  // call on the round-2 review, and the same wording the read-only view uses.
  const primaryWord = primaryMuscleLabel(category)

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-4 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
      >
        Edit muscle map
      </button>
    )
  }

  return (
    <form action={action} className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <input type="hidden" name="exerciseId" value={exerciseId} />
      {nextPrimary.map((m) => (
        <input key={`p-${m}`} type="hidden" name="primary" value={m} />
      ))}
      {nextSecondary.map((m) => (
        <input key={`s-${m}`} type="hidden" name="secondary" value={m} />
      ))}

      {/* Live preview. The point of editing here rather than on a sheet. */}
      <MuscleMap primary={nextPrimary} secondary={nextSecondary} />

      <p className="text-xs text-subtle">
        Tap once for <span className="font-medium text-brand">{primaryWord.toLowerCase()}</span>,
        again for <span className="font-medium text-accent">secondary</span>, again to clear.
      </p>

      <div className="flex flex-wrap gap-2">
        {MUSCLES.map((m) => {
          const role = roles[m] ?? null
          return (
            <button
              key={m}
              type="button"
              onClick={() => cycle(m)}
              aria-pressed={role !== null}
              className={cn(
                'min-h-11 cursor-pointer rounded-full border px-3 text-xs transition-[transform,background-color,border-color] duration-100 ease-out active:scale-[0.97]',
                role === 'primary' && 'border-brand bg-brand text-brand-foreground',
                role === 'secondary' && 'border-accent bg-accent/15 text-accent',
                role === null &&
                  'border-border bg-elevated text-muted hover:border-border-strong hover:text-fg',
              )}
            >
              {muscleLabel(m)}
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
          Save muscle map
        </MiniSubmit>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-11 cursor-pointer px-2 text-sm text-muted transition-colors hover:text-fg"
        >
          Cancel
        </button>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
      </div>
    </form>
  )
}
