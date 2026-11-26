'use client'

import { useActionState, useMemo, useState } from 'react'
import { applyProgression, type ActionState } from '@/app/actions/progression'
import { Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { buildPlan, MODELS, rxShort, type ModelKey } from '@/lib/periodization'
import { cn } from '@/lib/utils'

/**
 * Progress a program from its week 1 (O9). He picks a model and reads every week before anything
 * is written — the preview is the same engine Apply runs on the server. Every field is in state
 * and the form's reset is cancelled: a refused Apply must not drop the model or the tick (CLAUDE.md).
 */
export function ProgressionPanel({
  programId,
  weeks,
  trainingDays,
  week1Count,
  laterCount,
}: {
  programId: string
  weeks: number
  /** Week 1's training days, in order (e.g. [1, 3, 5]) — daily undulating gives each its own numbers. */
  trainingDays: number[]
  week1Count: number
  /** Workouts already in weeks 2 onward: Apply replaces them. */
  laterCount: number
}) {
  const [state, action] = useActionState<ActionState, FormData>(applyProgression, undefined)
  useActionRefresh(state)
  const [model, setModel] = useState<ModelKey>('block')
  const [confirmed, setConfirmed] = useState(false)
  const daySlots = Math.max(1, trainingDays.length)
  const plan = useMemo(() => buildPlan(model, weeks, daySlots), [model, weeks, daySlots])
  const byWeek = useMemo(() => {
    const m = new Map<number, typeof plan>()
    for (const c of plan) m.set(c.week, [...(m.get(c.week) ?? []), c])
    return [...m.entries()]
  }, [plan])
  const summary = MODELS.find((m) => m.key === model)!.summary

  if (week1Count === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
        Put week 1&rsquo;s workouts on the program, then pick a model and every week fills itself in.
      </p>
    )
  }

  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <input type="hidden" name="programId" value={programId} />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,16rem)_1fr] sm:items-end">
        <div>
          <Label htmlFor="progression-model">Model</Label>
          <Select id="progression-model" name="model" value={model} onChange={(e) => setModel(e.target.value as ModelKey)} className={selectClass}>
            {MODELS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </Select>
        </div>
        <p className="text-sm text-muted">{summary}</p>
      </div>

      <p className="text-xs text-subtle">
        {`Main lifts take the numbers below. Rows marked Accessory run 12.5% lighter with 3 more reps. Week 1's exercises are kept; their sets, reps, % of max, RPE, rest and tempo are set for every week, and a typed weight gives way to the % of max (a word like "bodyweight" stays).`}
      </p>

      <div className="max-h-[28rem] overflow-y-auto rounded-lg border border-border">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-elevated text-xs uppercase tracking-wide text-subtle">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Week</th>
              <th scope="col" className="px-3 py-2 font-medium">Phase</th>
              <th scope="col" className="px-3 py-2 font-medium">Main lifts</th>
              <th scope="col" className="hidden px-3 py-2 font-medium sm:table-cell">Accessories</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {/* Only daily undulating gives days their own numbers; every other model gives each
                training day the week's, so one row says it (the first cut repeated it per day). */}
            {byWeek.map(([week, cells]) =>
              (model === 'dup' ? cells : cells.slice(0, 1)).map((c, i, shown) => (
                <tr key={`${week}-${c.slot}`} className={cn(c.primary.deload && 'bg-elevated/60')}>
                  {i === 0 && (
                    <th scope="row" rowSpan={shown.length} className="px-3 py-2 align-top font-medium tabular-nums text-fg">
                      {week}
                    </th>
                  )}
                  <td className="px-3 py-2 align-top text-muted">
                    {c.primary.phase}
                    {shown.length > 1 ? <span className="block text-xs text-subtle">{`Day ${trainingDays[c.slot] ?? c.slot + 1}`}</span> : null}
                  </td>
                  <td className="px-3 py-2 align-top tabular-nums text-fg">
                    {rxShort(c.primary)}
                    <span className="block text-xs text-subtle">{`RPE ${c.primary.rpe} · ${c.primary.restSeconds} s · ${c.primary.tempo}`}</span>
                  </td>
                  <td className="hidden px-3 py-2 align-top tabular-nums text-muted sm:table-cell">{rxShort(c.accessory)}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>

      {laterCount > 0 && weeks > 1 && (
        <label className="flex min-h-11 cursor-pointer items-start gap-2 text-sm text-muted">
          <input
            type="checkbox"
            required
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-1 h-4 w-4 cursor-pointer accent-brand"
          />
          <span>
            {`Replace what's in weeks 2–${weeks} now (${laterCount} workout${laterCount === 1 ? '' : 's'}). Clients already on this program keep theirs.`}
          </span>
        </label>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">Apply to the program</MiniSubmit>
        {state?.error && (
          <span role="alert" className="text-sm text-danger">
            {state.error}
          </span>
        )}
        {state?.ok && (
          <span role="status" className="text-sm text-brand">
            {state.ok}
          </span>
        )}
      </div>
    </form>
  )
}
