'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { logFood, type ActionState } from '@/app/actions/nutrition'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { amountLabel, forGrams } from '@/lib/nutrition'
import type { CatalogFood } from '@/lib/nutrition-data'

const GRAMS = '__grams'

/**
 * Search the USDA's everyday foods (O7, step 2) and log one by the portion: "1 cup", "2 × 1 slice",
 * or grams. The numbers are worked out from the food's per-100 g figures and logged as they stand,
 * so a later change to the catalogue never rewrites the entry.
 */
export function FoodSearch({ day }: { day: string }) {
  const [state, act] = useActionState<ActionState, FormData>(logFood, undefined)
  useActionRefresh(state)
  const [q, setQ] = useState('')
  const [results, setResults] = useState<CatalogFood[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [picked, setPicked] = useState<CatalogFood | null>(null)
  const [portion, setPortion] = useState(GRAMS)
  const [quantity, setQuantity] = useState('1')
  const [grams, setGrams] = useState('100')
  const controller = useRef<AbortController | null>(null)

  // A new success closes the chooser and clears the search for the next food — once per result.
  const [handled, setHandled] = useState<ActionState>(undefined)
  if (state?.ok && state !== handled) {
    setHandled(state)
    setPicked(null)
    setQ('')
    setResults([])
    setStatus('idle')
  }

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return
    const t = setTimeout(async () => {
      controller.current?.abort()
      const c = new AbortController()
      controller.current = c
      setStatus('loading')
      try {
        const res = await fetch(`/api/foods/search?q=${encodeURIComponent(term)}`, { signal: c.signal })
        const body = (await res.json()) as { foods?: CatalogFood[] }
        if (c.signal.aborted) return
        setResults(res.ok ? (body.foods ?? []) : [])
        setStatus(res.ok ? 'done' : 'error')
      } catch {
        if (!c.signal.aborted) setStatus('error')
      }
    }, 250)
    return () => clearTimeout(t)
  }, [q])

  const choose = (f: CatalogFood) => {
    setPicked(f)
    setPortion(f.portions.length ? '0' : GRAMS)
    setQuantity('1')
    setGrams('100')
  }

  const chosen = picked && portion !== GRAMS ? picked.portions[Number(portion)] : null
  const qty = Number(quantity) || 0
  const totalGrams = chosen ? chosen.grams * qty : Number(grams) || 0
  const numbers = picked ? forGrams(picked.per100, totalGrams) : null
  const amount = picked ? amountLabel(qty, chosen, totalGrams) : ''
  const term = q.trim()

  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="food-search">Search foods</Label>
        <div className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-subtle" aria-hidden />
          <Input
            id="food-search"
            type="search"
            autoComplete="off"
            placeholder="Greek yogurt, banana, chicken breast…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPicked(null)
              if (e.target.value.trim().length < 2) {
                setResults([])
                setStatus('idle')
              }
            }}
            className="pl-10"
          />
        </div>
      </div>

      <p aria-live="polite" className="sr-only">
        {status === 'done' ? `${results.length} ${results.length === 1 ? 'food' : 'foods'} found` : ''}
      </p>

      {!picked && term.length >= 2 && status === 'done' && results.length === 0 && (
        <p className="text-sm text-muted">{`Nothing matches "${term}". Type it in below instead.`}</p>
      )}
      {!picked && status === 'error' && <p className="text-sm text-danger">Search isn&rsquo;t working right now. Type it in below instead.</p>}

      {!picked && term.length >= 2 && results.length > 0 && (
        <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-elevated">
          {results.map((f) => {
            const first = f.portions[0]
            const k = first ? forGrams(f.per100, first.grams).calories : Math.round(f.per100.calories)
            return (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => choose(f)}
                  className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-card"
                >
                  <span className="min-w-0 text-sm text-fg">{f.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-subtle">
                    {`${first ? first.label : '100 g'} · ${k.toLocaleString('en-US')} kcal`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {picked && numbers && (
        <form action={act} className="space-y-3 rounded-lg border border-brand/40 bg-elevated p-3">
          <input type="hidden" name="day" value={day} />
          <input type="hidden" name="name" value={picked.name} />
          <input type="hidden" name="amount" value={amount} />
          <input type="hidden" name="calories" value={numbers.calories} />
          <input type="hidden" name="protein" value={numbers.protein} />
          <input type="hidden" name="carbs" value={numbers.carbs} />
          <input type="hidden" name="fat" value={numbers.fat} />
          <input type="hidden" name="source" value="usda" />
          <input type="hidden" name="foodId" value={picked.id} />
          <p className="text-sm font-medium text-fg">{picked.name}</p>
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <div>
              <Label htmlFor="food-portion">Portion</Label>
              <Select id="food-portion" className={selectClass} value={portion} onChange={(e) => setPortion(e.target.value)}>
                {picked.portions.map((p, i) => (
                  <option key={p.label} value={String(i)}>
                    {`${p.label} (${p.grams} g)`}
                  </option>
                ))}
                <option value={GRAMS}>Grams</option>
              </Select>
            </div>
            {portion === GRAMS ? (
              <div>
                <Label htmlFor="food-grams">Grams</Label>
                <Input id="food-grams" type="number" inputMode="decimal" min={1} max={5000} step="1" value={grams} onChange={(e) => setGrams(e.target.value)} />
              </div>
            ) : (
              <div>
                <Label htmlFor="food-qty">How many</Label>
                <Input id="food-qty" type="number" inputMode="decimal" min={0.25} max={50} step="0.25" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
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
              onClick={() => setPicked(null)}
              className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              Back to results
            </button>
          </div>
        </form>
      )}

      {state?.ok && <p role="status" className="text-sm text-muted">{state.ok}</p>}
      {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      <p className="text-xs text-subtle">Food data: USDA FoodData Central.</p>
    </div>
  )
}
