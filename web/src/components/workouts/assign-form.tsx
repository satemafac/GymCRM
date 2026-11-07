'use client'

import { useActionState } from 'react'
import { assignWorkout, type ActionState } from '@/app/actions/workouts'
import { Label, MiniSubmit, selectClass, Input, Select } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import type { TemplateRow } from '@/lib/coaching-data'

export function AssignForm({
  templates,
  clients,
  today,
}: {
  templates: TemplateRow[]
  clients: { id: string; name: string; canProgram: boolean }[]
  // Passed from the server so the default date matches the trainer's timezone rather
  // than the browser's — and so it can't differ between render and hydration.
  today: string
}) {
  const [state, action] = useActionState<ActionState, FormData>(assignWorkout, undefined)
  useActionRefresh(state)

  if (templates.length === 0 || clients.length === 0) return null

  // An in-person client cannot read an assignment — the database refuses the write too
  // (20260909000002). Listing them here anyway and failing on submit would be the app
  // telling the trainer his roster is one thing and then behaving as if it were another.
  const assignable = clients.filter((c) => c.canProgram)
  const gated = clients.length - assignable.length

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor="assign-tpl">Workout</Label>
          <Select id="assign-tpl" name="templateId" className={selectClass} required>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="assign-client">Client</Label>
          <Select
            id="assign-client"
            name="clientId"
            className={selectClass}
            required
            disabled={assignable.length === 0}
          >
            {assignable.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            {assignable.length === 0 && <option value="">No one to assign to</option>}
          </Select>
        </div>
        <div>
          <Label htmlFor="assign-date">Date</Label>
          <Input id="assign-date" name="scheduledOn" type="date" defaultValue={today} />
        </div>
      </div>

      {/* Says WHY they are missing, and how to change it. "Some clients aren't listed" would
          send him hunting; naming the setting and where it lives ends the hunt. */}
      {gated > 0 && (
        <p className="text-xs text-subtle">
          {gated} in-person {gated === 1 ? 'client is' : 'clients are'}{' '}
          not listed — in-person clients don&rsquo;t get workouts. Change someone to Hybrid or
          Online on the Clients screen to program for them.
        </p>
      )}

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
