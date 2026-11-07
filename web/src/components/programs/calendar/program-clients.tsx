'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { assignProgram, endClientProgram, type ActionState } from '@/app/actions/program-calendar'
import { Input, Label, MiniSubmit, selectClass, Select } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useConfirmSubmit } from '@/lib/use-confirm-submit'
import {
  formatProgramDate,
  programDate,
  programProgress,
  weekdayName,
} from '@/lib/program-calendar'
import type { RosterOption } from '@/lib/roster-data'
import type { ProgramEnrolment } from '@/lib/program-calendar-data'

/** Put a client on the program from a start date — day 1 lands on that date. */
export function AssignProgram({
  programId,
  clients,
  defaultStart,
  hasWorkouts,
}: {
  programId: string
  clients: RosterOption[]
  /** The next Monday in the studio's timezone, worked out on the server. */
  defaultStart: string
  hasWorkouts: boolean
}) {
  const [state, action] = useActionState<ActionState, FormData>(assignProgram, undefined)
  useActionRefresh(state)
  const [start, setStart] = useState(defaultStart)

  // In-person clients cannot read a workout — the database refuses these writes too. Listing
  // them and failing on submit would be the app contradicting itself (the single-workout form
  // made the same call).
  const assignable = clients.filter((c) => c.canProgram)
  const gated = clients.length - assignable.length

  if (!hasWorkouts) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
        Put some workouts on the program, then you can start clients on it.
      </p>
    )
  }

  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <input type="hidden" name="programId" value={programId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="assign-program-client">Client</Label>
          <Select
            id="assign-program-client"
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
          <Label htmlFor="assign-program-start">Starts on</Label>
          <Input
            id="assign-program-start"
            name="startOn"
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            required
          />
        </div>
      </div>
      {/^\d{4}-\d{2}-\d{2}$/.test(start) && (
        <p className="text-xs text-subtle">
          {`Day 1 of every week is a ${weekdayName(start)}. Week 1, day 1 is ${formatProgramDate(start)}.`}
        </p>
      )}
      {gated > 0 && (
        <p className="text-xs text-subtle">
          {`${gated} in-person ${gated === 1 ? 'client is' : 'clients are'} not listed — in-person clients don’t get workouts. Change someone to Hybrid or Online on the Clients screen to program for them.`}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <MiniSubmit className="bg-brand px-4 text-brand-foreground hover:opacity-90">Put on program</MiniSubmit>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        {state?.ok && (
          <span role="status" className="text-sm text-brand">
            {state.ok}
          </span>
        )}
      </div>
    </form>
  )
}

/** Who is on the program, where they are in it, and a way to take them off. */
export function EnrolmentList({
  programId,
  enrolments,
  today,
}: {
  programId: string
  enrolments: ProgramEnrolment[]
  today: string
}) {
  if (enrolments.length === 0) {
    return <p className="text-sm text-muted">No one is on this program yet.</p>
  }

  return (
    <ul className="space-y-2">
      {enrolments.map((e) => {
        const progress = programProgress(e.startOn, today, e.weeks)
        const status = e.endedAt
          ? 'Stopped'
          : progress.state === 'upcoming'
            ? `Starts ${formatProgramDate(e.startOn)}`
            : progress.state === 'running'
              ? `Week ${progress.week} of ${e.weeks}`
              : 'Finished'
        const live = !e.endedAt && progress.state !== 'finished'
        return (
          <li
            key={e.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3"
          >
            <span className="min-w-0 flex-1">
              <Link
                href={`/dashboard/clients/${e.clientId}`}
                className="block truncate font-medium text-fg transition-opacity hover:opacity-80"
              >
                {e.clientName}
              </Link>
              <span className="block text-xs tabular-nums text-muted">
                {[
                  status,
                  e.endedAt
                    ? // Stopped: the dates it would have run, not an end date it no longer has.
                      `was ${formatProgramDate(e.startOn)} – ${formatProgramDate(programDate(e.startOn, e.weeks, 7))}`
                    : progress.state === 'upcoming'
                      ? // An upcoming one already says when it starts.
                        `ends ${formatProgramDate(programDate(e.startOn, e.weeks, 7))}`
                      : `started ${formatProgramDate(e.startOn)} · ends ${formatProgramDate(programDate(e.startOn, e.weeks, 7))}`,
                  e.purchased ? 'bought' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            {live && <StopProgram programId={programId} enrolment={e} />}
          </li>
        )
      })}
    </ul>
  )
}

function StopProgram({ programId, enrolment }: { programId: string; enrolment: ProgramEnrolment }) {
  const [state, action] = useActionState<ActionState, FormData>(endClientProgram, undefined)
  useActionRefresh(state)
  const [formRef, gate] = useConfirmSubmit(true)

  return (
    <form ref={formRef} action={action} onSubmit={gate.onSubmit} className="shrink-0">
      <input type="hidden" name="enrolmentId" value={enrolment.id} />
      <input type="hidden" name="programId" value={programId} />
      <MiniSubmit className="border border-border font-normal text-muted hover:border-danger hover:text-danger">
        Stop<span className="sr-only">{` ${enrolment.clientName}’s program`}</span>
      </MiniSubmit>
      <ConfirmDialog
        open={gate.open}
        title={`Take ${enrolment.clientName} off this program?`}
        message="Workouts they haven't started come off their calendar. Anything they've done or started stays."
        confirmLabel="Stop program"
        onCancel={gate.cancel}
        onConfirm={gate.confirm}
      />
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  )
}
