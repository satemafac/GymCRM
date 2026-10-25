'use client'

import { useActionState, useState } from 'react'
import { copyFoodDay, logFood, type ActionState } from '@/app/actions/nutrition'
import { Input, Label, MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { caloriesOf } from '@/lib/nutrition'
import type { FoodEntry } from '@/lib/nutrition-data'
import { FoodSearch } from '@/components/nutrition/food-search'
import { BarcodeScanner } from '@/components/nutrition/barcode-scanner'

/**
 * Logging food (O7): searched for, scanned off the packet, one tap for something eaten before, or
 * typed in off a label — every way ends in the same `logFood`.
 *
 * The typed fields hold their own state — React resets a form once its action has run, refused
 * or not (CLAUDE.md), and a refusal here would otherwise wipe four numbers copied off a label.
 */
export function AddFood({
  day,
  isToday,
  recent,
  copyFrom,
}: {
  day: string
  isToday: boolean
  recent: FoodEntry[]
  /** The day before, when it has anything on it: "copy yesterday" in one tap. */
  copyFrom: { day: string; label: string; count: number } | null
}) {
  const [state, act] = useActionState<ActionState, FormData>(logFood, undefined)
  // The recent chips answer on their own line: a tap must not clear what is half-typed below.
  const [recentState, actRecent] = useActionState<ActionState, FormData>(logFood, undefined)
  const [copyState, copy] = useActionState<ActionState, FormData>(copyFoodDay, undefined)
  useActionRefresh(state)
  useActionRefresh(recentState)
  useActionRefresh(copyState)

  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [calories, setCalories] = useState('')
  const [protein, setProtein] = useState('')
  const [carbs, setCarbs] = useState('')
  const [fat, setFat] = useState('')
  // Controlled fields keep their values after a success, so empty them for the next food — once
  // per result, recorded during render (React's pattern for reacting to a new value).
  const [cleared, setCleared] = useState<ActionState>(undefined)
  if (state?.ok && state !== cleared) {
    setCleared(state)
    setName('')
    setAmount('')
    setCalories('')
    setProtein('')
    setCarbs('')
    setFat('')
  }
  // A label always gives calories; a hand-worked estimate may not. Left empty, the macros decide.
  const fromMacros = caloriesOf({ protein: Number(protein) || 0, carbs: Number(carbs) || 0, fat: Number(fat) || 0 })

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-medium text-fg">{isToday ? 'Add food' : 'Add food to this day'}</h2>
        {copyFrom && (
          <form action={copy}>
            <input type="hidden" name="from" value={copyFrom.day} />
            <input type="hidden" name="to" value={day} />
            <MiniSubmit className="border border-border font-normal text-muted hover:border-border-strong hover:text-fg">
              {`Copy ${copyFrom.count} ${copyFrom.count === 1 ? 'food' : 'foods'} from ${copyFrom.label}`}
            </MiniSubmit>
          </form>
        )}
      </div>
      {copyState?.ok && <p role="status" className="text-sm text-muted">{copyState.ok}</p>}
      {copyState?.error && <p role="alert" className="text-sm text-danger">{copyState.error}</p>}

      <FoodSearch day={day} />
      <BarcodeScanner day={day} />

      {recent.length > 0 && (
        <div>
          <p className="mb-2 text-xs text-subtle">Recent — tap to add again</p>
          <ul className="flex flex-wrap gap-2">
            {recent.map((r) => (
              <li key={r.id}>
                <form action={actRecent}>
                  <input type="hidden" name="day" value={day} />
                  <input type="hidden" name="name" value={r.name} />
                  <input type="hidden" name="amount" value={r.amount ?? ''} />
                  <input type="hidden" name="calories" value={r.calories} />
                  <input type="hidden" name="protein" value={r.protein} />
                  <input type="hidden" name="carbs" value={r.carbs} />
                  <input type="hidden" name="fat" value={r.fat} />
                  <input type="hidden" name="source" value={r.source} />
                  {r.foodId && <input type="hidden" name="foodId" value={r.foodId} />}
                  <button
                    type="submit"
                    className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-elevated px-3 text-sm text-fg transition-[transform,border-color] duration-150 hover:border-border-strong active:scale-[0.98]"
                  >
                    <span>{r.name}</span>
                    <span className="text-xs tabular-nums text-subtle">{`${r.amount ? `${r.amount} · ` : ''}${r.calories.toLocaleString('en-US')} kcal`}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
          {recentState?.ok && <p role="status" className="mt-2 text-sm text-muted">{recentState.ok}</p>}
          {recentState?.error && <p role="alert" className="mt-2 text-sm text-danger">{recentState.error}</p>}
        </div>
      )}

      <form action={act} className="space-y-3 border-t border-border pt-4">
        <p className="text-sm text-muted">Or type it in, off the label</p>
        <input type="hidden" name="day" value={day} />
        <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
          <div>
            <Label htmlFor="food-name">Food</Label>
            <Input
              id="food-name"
              name="name"
              required
              maxLength={200}
              placeholder="Greek yogurt"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="food-amount">Amount (optional)</Label>
            <Input
              id="food-amount"
              name="amount"
              maxLength={60}
              placeholder="1 cup"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Macro id="food-protein" label="Protein (g)" name="protein" value={protein} onChange={setProtein} />
          <Macro id="food-carbs" label="Carbs (g)" name="carbs" value={carbs} onChange={setCarbs} />
          <Macro id="food-fat" label="Fat (g)" name="fat" value={fat} onChange={setFat} />
          <div>
            <Label htmlFor="food-calories">Calories</Label>
            <Input
              id="food-calories"
              type="number"
              inputMode="numeric"
              min={0}
              max={10000}
              step={1}
              placeholder={fromMacros > 0 ? String(fromMacros) : '0'}
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
            {/* The form posts the label's number when there is one, or the macros' total. */}
            <input type="hidden" name="calories" value={calories || String(fromMacros)} />
          </div>
        </div>
        <p className="text-xs text-subtle">
          {calories || fromMacros === 0
            ? 'Use the numbers on the label, for the amount you ate.'
            : `No calories typed: it will log ${fromMacros}, worked out from the macros.`}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <MiniSubmit className="bg-brand px-4 text-brand-foreground hover:opacity-90">Add</MiniSubmit>
          {state?.ok && <span role="status" className="text-sm text-muted">{state.ok}</span>}
          {state?.error && <span role="alert" className="text-sm text-danger">{state.error}</span>}
        </div>
      </form>
    </section>
  )
}

function Macro({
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
        inputMode="decimal"
        min={0}
        max={1000}
        step="0.1"
        placeholder="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
