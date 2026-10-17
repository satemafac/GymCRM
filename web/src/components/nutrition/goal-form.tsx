'use client'

import { useActionState, useState } from 'react'
import { setNutritionGoal, type ActionState } from '@/app/actions/nutrition'
import { Input, Label, MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { caloriesOf, type Suggestion, type Totals } from '@/lib/nutrition'

/**
 * The trainer sets a client's daily targets (O7): grams of protein, carbs and fat, with the
 * calories they make shown as he types. A suggestion from the client's intake is one tap away,
 * worked out to maintenance — eating under or over it is his call. Controlled fields, so a
 * refused save keeps what he typed.
 */
export function GoalForm({
  clientId,
  current,
  suggestion,
}: {
  clientId: string
  current: Totals | null
  suggestion: Suggestion | { missing: string[] }
}) {
  const [state, act] = useActionState<ActionState, FormData>(setNutritionGoal, undefined)
  useActionRefresh(state)
  const [protein, setProtein] = useState(current ? String(current.protein) : '')
  const [carbs, setCarbs] = useState(current ? String(current.carbs) : '')
  const [fat, setFat] = useState(current ? String(current.fat) : '')
  const kcal = caloriesOf({ protein: Number(protein) || 0, carbs: Number(carbs) || 0, fat: Number(fat) || 0 })

  return (
    <form action={act} className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <input type="hidden" name="clientId" value={clientId} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-medium text-fg">Daily targets</h3>
        <span className="text-sm tabular-nums text-muted">{kcal > 0 ? `${kcal.toLocaleString('en-US')} calories` : 'Not set'}</span>
      </div>

      {'missing' in suggestion ? (
        <p className="text-xs text-subtle">
          {`Add their ${listOf(suggestion.missing)} to their intake for a suggested starting point.`}
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-elevated px-3 py-2">
          <p className="text-xs text-muted">
            <span className="tabular-nums text-fg">
              {`Suggested: ${suggestion.protein} g protein, ${suggestion.carbs} g carbs, ${suggestion.fat} g fat`}
            </span>
            {/* The grams' own total, not the maintenance figure they were rounded from: two numbers
                a few calories apart read as a mistake. */}
            {` — ${suggestion.calories.toLocaleString('en-US')} calories, about maintenance for their intake`}
            {suggestion.notes.length ? ` (using ${suggestion.notes.join('; ')})` : ''}.
          </p>
          <button
            type="button"
            onClick={() => {
              setProtein(String(suggestion.protein))
              setCarbs(String(suggestion.carbs))
              setFat(String(suggestion.fat))
            }}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-3 text-sm text-fg transition-[transform,border-color] duration-150 hover:border-border-strong active:scale-[0.98]"
          >
            Use this
          </button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <Grams id="goal-protein" label="Protein (g)" name="protein" value={protein} onChange={setProtein} />
        <Grams id="goal-carbs" label="Carbs (g)" name="carbs" value={carbs} onChange={setCarbs} />
        <Grams id="goal-fat" label="Fat (g)" name="fat" value={fat} onChange={setFat} />
      </div>
      <p className="text-xs text-subtle">The same every day. Calories are 4 per gram of protein and carbs, 9 per gram of fat.</p>

      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="bg-brand px-4 text-brand-foreground hover:opacity-90">{current ? 'Save targets' : 'Set targets'}</MiniSubmit>
        {state?.ok && <span role="status" className="text-sm text-muted">{state.ok}</span>}
        {state?.error && <span role="alert" className="text-sm text-danger">{state.error}</span>}
      </div>
    </form>
  )
}

function listOf(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

function Grams({
  id,
  label,
  name,
  value,
  onChange,
}: {
  id: string
  label: string
  name: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        type="number"
        inputMode="numeric"
        min={0}
        max={2000}
        step={1}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
