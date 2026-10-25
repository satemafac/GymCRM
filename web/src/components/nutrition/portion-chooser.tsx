'use client'

import { useId, useState } from 'react'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { amountLabel, forGrams } from '@/lib/nutrition'
import type { CatalogFood } from '@/lib/nutrition-data'

const GRAMS = '__grams'

/**
 * How much of a catalogue food was eaten — a portion and how many, or grams — and the numbers it
 * comes to, posted to `logFood` by the caller's action. Shared by food search and the barcode
 * scanner, so a searched food and a scanned one are logged the same way. The numbers are worked
 * out from the per-100 g figures and logged as they stand, so a later change to the catalogue
 * never rewrites the entry.
 *
 * Mount it with `key={food.id}` so a new food starts from its own first portion.
 */
export function PortionChooser({
  food,
  day,
  source,
  foodId,
  action,
  onBack,
  backLabel,
  credit,
}: {
  food: CatalogFood
  day: string
  source: 'usda' | 'off'
  /** The catalogue id to record with the entry; left out when the food is not in `foods`. */
  foodId?: string
  action: (formData: FormData) => void
  onBack: () => void
  backLabel: string
  /** A line under the food naming where its data came from. */
  credit?: string
}) {
  // Search and the scanner can each have a chooser open, so the fields' ids are their own.
  const id = useId()
  const [portion, setPortion] = useState(food.portions.length ? '0' : GRAMS)
  const [quantity, setQuantity] = useState('1')
  const [grams, setGrams] = useState('100')

  const chosen = portion !== GRAMS ? food.portions[Number(portion)] : null
  const qty = Number(quantity) || 0
  const totalGrams = chosen ? chosen.grams * qty : Number(grams) || 0
  const numbers = forGrams(food.per100, totalGrams)
  const amount = amountLabel(qty, chosen, totalGrams, food.unit)
  const unitWord = food.unit === 'ml' ? 'Millilitres' : 'Grams'

  return (
    <form action={action} className="space-y-3 rounded-lg border border-brand/40 bg-elevated p-3">
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="name" value={food.name} />
      <input type="hidden" name="amount" value={amount} />
      <input type="hidden" name="calories" value={numbers.calories} />
      <input type="hidden" name="protein" value={numbers.protein} />
      <input type="hidden" name="carbs" value={numbers.carbs} />
      <input type="hidden" name="fat" value={numbers.fat} />
      <input type="hidden" name="source" value={source} />
      {foodId && <input type="hidden" name="foodId" value={foodId} />}
      <div>
        <p className="text-sm font-medium text-fg">{food.name}</p>
        {credit && <p className="text-xs text-subtle">{credit}</p>}
      </div>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <div>
          <Label htmlFor={`${id}-portion`}>Portion</Label>
          <Select id={`${id}-portion`} className={selectClass} value={portion} onChange={(e) => setPortion(e.target.value)}>
            {food.portions.map((p, i) => (
              <option key={p.label} value={String(i)}>
                {`${p.label} (${p.grams} ${food.unit})`}
              </option>
            ))}
            <option value={GRAMS}>{unitWord}</option>
          </Select>
        </div>
        {portion === GRAMS ? (
          <div>
            <Label htmlFor={`${id}-grams`}>{unitWord}</Label>
            <Input id={`${id}-grams`} type="number" inputMode="decimal" min={1} max={5000} step="1" value={grams} onChange={(e) => setGrams(e.target.value)} />
          </div>
        ) : (
          <div>
            <Label htmlFor={`${id}-qty`}>How many</Label>
            <Input id={`${id}-qty`} type="number" inputMode="decimal" min={0.25} max={50} step="0.25" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </div>
        )}
      </div>
      <p className="text-sm tabular-nums text-muted">
        {`${numbers.calories.toLocaleString('en-US')} kcal · P ${numbers.protein} · C ${numbers.carbs} · F ${numbers.fat}`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="bg-brand px-4 text-brand-foreground hover:opacity-90">Add</MiniSubmit>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
        >
          {backLabel}
        </button>
      </div>
    </form>
  )
}

/** The Open Database Licence asks for this wherever Open Food Facts' data is shown. */
export const OFF_CREDIT = 'Product data: Open Food Facts'
