'use client'

import { useActionState } from 'react'
import { deleteSchedule, setSchedule, type ActionState } from '@/app/actions/check-ins'
import { Label, MiniSubmit, selectClass, Select } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import type { FormRow, ScheduleRow } from '@/lib/check-in-data'

// 0 = Sunday, matching Postgres' extract(dow) and JS getDay().
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function summarise(weekdays: number[]): string {
  if (weekdays.length === 0) return 'No days'
  if (weekdays.length === 7) return 'Every day'
  return weekdays.map((d) => DAY_NAMES[d].slice(0, 3)).join(', ')
}

function RemoveSchedule({ id, label }: { id: string; label: string }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteSchedule, undefined)
  useActionRefresh(state)
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <MiniSubmit className="px-2 text-xs text-muted hover:text-danger">
        <span className="sr-only">Remove schedule: {label}</span>
        <span aria-hidden>Remove</span>
      </MiniSubmit>
    </form>
  )
}

export function ScheduleManager({
  forms,
  clients,
  schedules,
}: {
  forms: FormRow[]
  clients: { id: string; name: string }[]
  schedules: ScheduleRow[]
}) {
  const [state, action] = useActionState<ActionState, FormData>(setSchedule, undefined)
  useActionRefresh(state)

  if (forms.length === 0) return null

  return (
    <div className="space-y-4">
      {schedules.length > 0 && (
        <ul className="space-y-2">
          {schedules.map((s) => (
            <li
              key={s.id}
              className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-fg">
                  {s.clientName ?? 'Client'} — {s.formName}
                </span>
                <span className="block text-xs text-muted">{summarise(s.weekdays)}</span>
              </span>
              <RemoveSchedule id={s.id} label={`${s.clientName ?? 'Client'} — ${s.formName}`} />
            </li>
          ))}
        </ul>
      )}

      {clients.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
          No clients on the roster yet.
        </p>
      ) : (
        <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="sched-form">Form</Label>
              <Select id="sched-form" name="formId" className={selectClass} required>
                {forms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sched-client">Client</Label>
              <Select id="sched-client" name="clientId" className={selectClass} required>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <fieldset>
            <legend className="mb-1 block text-sm text-muted">Due on</legend>
            {/* Checkboxes rather than a multi-select: seven options that each need a
                44px target, and the whole week has to be visible at a glance. */}
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d, i) => (
                <label
                  key={i}
                  className="relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border bg-elevated text-sm text-muted transition-[transform,color,border-color,background-color] duration-100 ease-out has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-brand-foreground has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand active:scale-95"
                >
                  <input
                    type="checkbox"
                    name="weekdays"
                    value={i}
                    className="absolute h-0 w-0 opacity-0"
                  />
                  <span aria-hidden>{d}</span>
                  <span className="sr-only">{DAY_NAMES[i]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <MiniSubmit className="border border-border text-fg hover:border-border-strong">
              Save schedule
            </MiniSubmit>
            {state?.error && <span className="text-sm text-danger">{state.error}</span>}
            {state?.ok && <span className="text-sm text-brand">{state.ok}</span>}
          </div>
        </form>
      )}
    </div>
  )
}
