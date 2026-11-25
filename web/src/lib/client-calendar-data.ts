// One client's workouts for the calendar view (lib/client-calendar.ts groups them).
//
// RLS scopes it: a client reads their own (and their dependents'), staff read their workspace's —
// so the client's Workouts screen and the trainer's view of that client share this.
import type { createClient } from '@/lib/supabase/server'
import { addDays } from '@/lib/program-calendar'
import { EARLIER_DAYS, weekOfProgram, type CalendarItem } from '@/lib/client-calendar'

type Db = Awaited<ReturnType<typeof createClient>>

export async function getClientCalendar(
  db: Db,
  tenantId: string,
  clientId: string,
  today: string,
): Promise<CalendarItem[]> {
  const since = addDays(today, -EARLIER_DAYS)
  const { data } = await db
    .from('workout_assignments')
    .select(
      'id, title, scheduled_on, status, created_at, workout_templates(workout_template_items(count)), client_programs(title, start_on)',
    )
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    // Undated ones, and everything from a month ago on. Older history is the consistency card's
    // job, not this list's.
    .or(`scheduled_on.is.null,scheduled_on.gte.${since}`)
    .order('scheduled_on', { ascending: true, nullsFirst: false })
    // A year-long program at five days a week is 260; this is headroom, not a page size.
    .limit(600)

  return (data ?? []).map((r) => {
    const tpl = (Array.isArray(r.workout_templates) ? r.workout_templates[0] : r.workout_templates) as
      | { workout_template_items?: { count: number }[] }
      | undefined
    const cp = (Array.isArray(r.client_programs) ? r.client_programs[0] : r.client_programs) as
      | { title: string; start_on: string }
      | undefined
    const scheduledOn = (r.scheduled_on as string | null) ?? null
    return {
      id: r.id as string,
      title: r.title as string,
      scheduledOn,
      status: r.status as string,
      itemCount: tpl?.workout_template_items?.[0]?.count ?? 0,
      createdAt: r.created_at as string,
      program:
        cp && scheduledOn ? { title: cp.title, week: weekOfProgram(cp.start_on, scheduledOn) } : null,
    }
  })
}

export type ClientProgramRow = {
  id: string
  programId: string | null
  title: string
  weeks: number
  startOn: string
  endedAt: string | null
}

/** The programs a client has been put on, newest first — for "you are in week 2 of 12". */
export async function getClientPrograms(
  db: Db,
  tenantId: string,
  clientId: string,
): Promise<ClientProgramRow[]> {
  const { data } = await db
    .from('client_programs')
    .select('id, program_id, title, weeks, start_on, ended_at')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .order('start_on', { ascending: false })
    .limit(20)
  return (data ?? []).map((r) => ({
    id: r.id as string,
    programId: (r.program_id as string | null) ?? null,
    title: r.title as string,
    weeks: r.weeks as number,
    startOn: r.start_on as string,
    endedAt: (r.ended_at as string | null) ?? null,
  }))
}

export type ProgramEndingRow = {
  clientId: string
  clientProgramId: string
  title: string
  /** 'YYYY-MM-DD', the last day of the block's last week. */
  endsOn: string
}

/**
 * Whose current block runs out soon, or ran out with nothing next (O26) — `programs_ending`
 * (20261124000001) picks them, one row per client, so Today never reads a workspace of enrolments.
 * `today` is the studio's date (tenantToday). Staff only: anyone else gets an empty list.
 */
export async function getProgramsEnding(db: Db, tenantId: string, today: string): Promise<ProgramEndingRow[]> {
  const { data, error } = await db.rpc('programs_ending', { _tenant: tenantId, _today: today })
  if (error) throw new Error(`programs_ending: ${error.message}`)
  return ((data ?? []) as { client_id: string; client_program_id: string; title: string; ends_on: string }[])
    .map((r) => ({ clientId: r.client_id, clientProgramId: r.client_program_id, title: r.title, endsOn: r.ends_on }))
    .sort((a, b) => a.endsOn.localeCompare(b.endsOn))
}
