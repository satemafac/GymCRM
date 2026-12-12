'use client'

import { useActionState, useMemo, useState } from 'react'
import { removeClientMax, saveClientMax } from '@/app/actions/client-maxes'
import type { ActionState } from '@/app/actions/scheduling'
import { RowAction } from '@/components/scheduling/row-action'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { maxLbText, type ClientMax } from '@/lib/client-maxes'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useActionSuccess } from '@/lib/use-action-success'

type Exercise = { id: string; name: string; category: string; isActive: boolean }

/** "Nov 3, 2026" from a calendar day, never through a timestamp (a date-only value is no instant). */
function dayText(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  )
}

/**
 * A client's maxes (his spreadsheet's "Current maxes", in the app). A program row written as a % of
 * max reads in pounds from these: "75% of max ≈ 170 lb" on a 225 bench, from the client's first
 * workout. Without one, the app falls back on the client's own logged sets, as before.
 */
export function ClientMaxes({
  clientId,
  maxes,
  exercises,
  today,
}: {
  clientId: string
  maxes: ClientMax[]
  exercises: Exercise[]
  /** The studio's date, so "Tested" starts at today on the studio's calendar. */
  today: string
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveClientMax, undefined)
  useActionRefresh(state)
  const [query, setQuery] = useState('')
  const [testedOn, setTestedOn] = useState(today)
  useActionSuccess(state?.ok, () => setQuery(''))

  // The same in-memory search the workout builder uses: instant, and the library is one read.
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const active = exercises.filter((e) => e.isActive)
    return (q ? active.filter((e) => e.name.toLowerCase().includes(q)) : active).slice(0, 40)
  }, [exercises, query])

  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h3 className="font-medium text-fg">Maxes</h3>
      <p className="mt-1 text-sm text-muted">
        A program’s % of max is worked out from these. Without one, it uses their best lift of the last 90 days.
      </p>

      {maxes.length > 0 && (
        <ul className="mt-4 divide-y divide-border">
          {maxes.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="text-sm text-fg">{m.exerciseName}</p>
                <p className="text-xs tabular-nums text-muted">
                  {`${maxLbText(m.maxKg)} lb${m.testedOn ? ` · tested ${dayText(m.testedOn)}` : ''}`}
                </p>
              </div>
              <RowAction
                action={removeClientMax}
                id={m.id}
                label="Remove"
                confirm={{
                  title: `Remove the ${m.exerciseName} max?`,
                  message: 'Their loads for it go back to what their own logged sets say.',
                  confirmLabel: 'Remove',
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {/* Every field the server could refuse is one the browser checks first (required, min,
          max), so a refused save cannot wipe what was typed. The lift's select is uncontrolled and
          follows the search; the date is in state. */}
      <form action={action} className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
        <input type="hidden" name="clientId" value={clientId} />
        <div>
          <Label htmlFor={`max-q-${clientId}`}>Find a lift</Label>
          <Input
            id={`max-q-${clientId}`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Bench, squat, deadlift…"
          />
        </div>
        <div>
          <Label htmlFor={`max-ex-${clientId}`}>Lift</Label>
          <Select id={`max-ex-${clientId}`} name="exerciseId" className={selectClass} required>
            {matches.length === 0 && (
              <option value="" disabled>
                Nothing matches
              </option>
            )}
            {matches.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {e.category}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`max-lb-${clientId}`}>Max (lb)</Label>
          <Input
            id={`max-lb-${clientId}`}
            name="maxLb"
            type="number"
            inputMode="decimal"
            min={1}
            max={1300}
            step={0.5}
            required
            placeholder="225"
            className="tabular-nums"
          />
        </div>
        <div>
          <Label htmlFor={`max-on-${clientId}`}>Tested</Label>
          <Input
            id={`max-on-${clientId}`}
            name="testedOn"
            type="date"
            value={testedOn}
            max={today}
            onChange={(e) => setTestedOn(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Save max</MiniSubmit>
          <span className="text-xs text-subtle">Saving a lift already listed replaces its max.</span>
          {state?.error && (
            <span role="alert" className="text-sm text-danger">
              {state.error}
            </span>
          )}
          {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
        </div>
      </form>
    </div>
  )
}
