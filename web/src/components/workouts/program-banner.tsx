import Link from 'next/link'
import { formatProgramDate, programProgress } from '@/lib/program-calendar'
import type { ClientProgramRow } from '@/lib/client-calendar-data'

/**
 * "12-week beginner — week 2 of 12": where a client is in each program they are on now. Stopped
 * and finished ones are left out; the calendar below still shows what they did. For the trainer
 * (`linkToProgram`) each one links to the program, where it can be stopped.
 */
export function ProgramBanner({
  programs,
  today,
  linkToProgram = false,
}: {
  programs: ClientProgramRow[]
  today: string
  linkToProgram?: boolean
}) {
  const current = programs
    .map((p) => ({ p, progress: programProgress(p.startOn, today, p.weeks) }))
    .filter(({ p, progress }) => !p.endedAt && progress.state !== 'finished')
  if (current.length === 0) return null

  return (
    <ul className="space-y-2">
      {current.map(({ p, progress }) => {
        const where =
          progress.state === 'running'
            ? `Week ${progress.week} of ${p.weeks}`
            : `Starts ${formatProgramDate(p.startOn)}`
        const body = (
          <>
            <span className="block truncate font-medium text-fg">{p.title}</span>
            <span className="block text-xs tabular-nums text-brand">{where}</span>
          </>
        )
        return (
          <li key={p.id}>
            {linkToProgram && p.programId ? (
              <Link
                href={`/dashboard/programs/${p.programId}`}
                className="block rounded-xl border border-brand/30 bg-card px-4 py-3 transition-colors hover:border-brand/60"
              >
                {body}
              </Link>
            ) : (
              <div className="rounded-xl border border-brand/30 bg-card px-4 py-3">{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
