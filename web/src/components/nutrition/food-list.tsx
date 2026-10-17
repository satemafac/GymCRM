'use client'

import { useActionState } from 'react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { deleteFood, type ActionState } from '@/app/actions/nutrition'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useFormStatus } from 'react-dom'
import type { FoodEntry } from '@/lib/nutrition-data'

const g = (n: number) => `${Math.round(n * 10) / 10}`

/**
 * A day's log. `editable` is the client's own list, each entry with a remove button; the
 * trainer sees the same list read-only. A removed row vanishing is the confirmation, so only a
 * failure says anything.
 */
export function FoodList({ entries, editable }: { entries: FoodEntry[]; editable: boolean }) {
  const [state, act] = useActionState<ActionState, FormData>(deleteFood, undefined)
  useActionRefresh(state)

  if (entries.length === 0) return null
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {entries.map((e) => (
          <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-fg">
                {e.name}
                {e.amount ? <span className="text-muted">{` · ${e.amount}`}</span> : null}
              </p>
              <p className="mt-0.5 text-xs tabular-nums text-subtle">
                {`P ${g(e.protein)} · C ${g(e.carbs)} · F ${g(e.fat)}`}
              </p>
            </div>
            <span className="shrink-0 text-sm tabular-nums text-fg">{`${e.calories.toLocaleString('en-US')} kcal`}</span>
            {editable && (
              <form action={act}>
                <input type="hidden" name="id" value={e.id} />
                <RemoveButton label={e.name} />
              </form>
            )}
          </li>
        ))}
      </ul>
      {state?.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </div>
  )
}

function RemoveButton({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={`Remove ${label}`}
      className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-subtle transition-colors hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-50"
    >
      <XMarkIcon className="h-5 w-5" aria-hidden />
    </button>
  )
}
