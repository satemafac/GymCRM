'use client'

import { useActionState } from 'react'
import { assignWorkout, type ActionState } from '@/app/actions/workouts'
import { Label, MiniSubmit, selectClass, Input } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import type { TemplateRow } from '@/lib/coaching-data'

export function AssignForm({
  templates,
  clients,
  today,
}: {
  templates: TemplateRow[]
  clients: { id: string; name: string }[]
  // Passed from the server so the default date matches the trainer's timezone rather
  // than the browser's — and so it can't differ between render and hydration.
  today: string
}) {
  const [state, action] = useActionState<ActionState, FormData>(assignWorkout, undefined)
  useActionRefresh(state)

  if (templates.length === 0 || clients.length === 0) return null

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor="assign-tpl">Workout</Label>
          <select id="assign-tpl" name="templateId" className={selectClass} required>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="assign-client">Client</Label>
          <select id="assign-client" name="clientId" className={selectClass} required>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="assign-date">Date</Label>
          <Input id="assign-date" name="scheduledOn" type="date" defaultValue={today} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="border border-border text-fg hover:border-border-strong">
          Assign
        </MiniSubmit>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
      </div>
    </form>
  )
}
