'use client'

import { useActionState } from 'react'
import { updateReminderTimes, type ActionState } from '@/app/actions/tenant'
import { FieldError, Label, Select, SubmitButton, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { hourText, WORKOUT_REMINDER_WINDOW_HOURS } from '@/lib/reminder-times'

const HOURS = Array.from({ length: 24 }, (_, h) => h)

/**
 * When reminders go out (O20b/c, his email of 2026-11-05: "workouts at 5 AM, check-ins in the
 * evening or a custom time"). Two hours on the studio's clock; workout reminders start off, so
 * nobody is woken by one until he turns them on.
 */
export function RemindersForm({ checkInHour, workoutHour }: { checkInHour: number; workoutHour: number | null }) {
  const [state, action] = useActionState<ActionState, FormData>(updateReminderTimes, undefined)
  useActionRefresh(state)

  return (
    <form action={action} className="space-y-5">
      <div>
        <h2 className="text-lg font-medium text-fg">Reminders</h2>
        <p className="mt-1 text-sm text-muted">Times are your studio&rsquo;s. Clients get them as a notification on their phone.</p>
      </div>

      <div>
        <Label htmlFor="checkInHour">Check-in reminders</Label>
        <Select id="checkInHour" name="checkInHour" defaultValue={checkInHour} className={selectClass}>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {hourText(h)}
            </option>
          ))}
        </Select>
        <p className="mt-1 text-xs text-subtle">On the day a check-in is due, if it isn&rsquo;t done yet. Also sent by email.</p>
      </div>

      <div>
        <Label htmlFor="workoutHour">Workout reminders</Label>
        <Select id="workoutHour" name="workoutHour" defaultValue={workoutHour ?? 'off'} className={selectClass}>
          <option value="off">Off</option>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {hourText(h)}
            </option>
          ))}
        </Select>
        <p className="mt-1 text-xs text-subtle">
          {`On the morning a workout is scheduled, until they start it. If it can't go out within ${WORKOUT_REMINDER_WINDOW_HOURS} hours of that time, it's skipped that day rather than sent late. No email.`}
        </p>
      </div>

      <p className="text-xs text-subtle">
        Session reminders aren&rsquo;t on a clock: they go three hours before your free-cancellation window closes,
        and never overnight.
      </p>

      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      <SubmitButton>Save reminders</SubmitButton>
    </form>
  )
}
