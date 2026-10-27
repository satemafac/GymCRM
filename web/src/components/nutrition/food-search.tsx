'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { logFood, type ActionState } from '@/app/actions/nutrition'
import { Input, Label } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { forGrams } from '@/lib/nutrition'
import type { CatalogFood } from '@/lib/nutrition-data'
import { OFF_CREDIT, PortionChooser } from '@/components/nutrition/portion-chooser'

// Products scanned before are in the catalogue too, and turn up in search after the USDA's foods.
const isOff = (f: CatalogFood) => f.id.startsWith('off:')

/**
 * Search the USDA's everyday foods (O7, step 2) and log one by the portion: "1 cup", "2 × 1 slice",
 * or grams — in the chooser the barcode scanner shares (`PortionChooser`).
 */
export function FoodSearch({ day }: { day: string }) {
  const [state, act] = useActionState<ActionState, FormData>(logFood, undefined)
  useActionRefresh(state)
  const [q, setQ] = useState('')
  const [results, setResults] = useState<CatalogFood[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [picked, setPicked] = useState<CatalogFood | null>(null)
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
                  onClick={() => setPicked(f)}
                  className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-card"
                >
                  <span className="min-w-0 text-sm text-fg">{f.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-subtle">
                    {`${first ? first.label : `100 ${f.unit}`} · ${k.toLocaleString('en-US')} kcal`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {picked && (
        <PortionChooser
          key={picked.id}
          food={picked}
          day={day}
          source={isOff(picked) ? 'off' : 'usda'}
          foodId={picked.id}
          action={act}
          onBack={() => setPicked(null)}
          backLabel="Back to results"
          credit={isOff(picked) ? OFF_CREDIT : undefined}
        />
      )}

      {state?.ok && <p role="status" className="text-sm text-muted">{state.ok}</p>}
      {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      <p className="text-xs text-subtle">
        {!picked && results.some(isOff) ? `Food data: USDA FoodData Central. ${OFF_CREDIT}.` : 'Food data: USDA FoodData Central.'}
      </p>
    </div>
  )
}
