// Programs ending (O26, 20261124000001): when a client's current block runs out, so the trainer
// writes the next one in time. Pure — the words and the windows, held to the SQL by
// verify:program-refresh. Who is due is decided in SQL (programs_ending, claim_programs_ending).

/** The heads-up goes out from this many days before a block ends (SQL: `_today + 7`). */
export const NOTICE_DAYS = 7
/** Today keeps listing a block this many days after it ran out (SQL: `_today - 14`). */
export const RAN_OUT_DAYS = 14

/** Whole days from `a` to `b`, both 'YYYY-MM-DD' studio dates — no clock, so no time zone. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
}

/** "Mon Nov 30" for a 'YYYY-MM-DD' date, read as that calendar day wherever this runs. */
export function dayText(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

export type Ending = { phrase: string; overdue: boolean; soon: boolean }

/** How a block's end reads on Today: "ends Mon Nov 30 (in 6 days)", "ends today", "ran out Nov 20". */
export function endingPhrase(endsOn: string, today: string): Ending {
  const d = daysBetween(today, endsOn)
  if (d > 1) return { phrase: `ends ${dayText(endsOn)} (in ${d} days)`, overdue: false, soon: d <= NOTICE_DAYS }
  if (d === 1) return { phrase: 'ends tomorrow', overdue: false, soon: true }
  if (d === 0) return { phrase: 'ends today', overdue: false, soon: true }
  if (d === -1) return { phrase: 'ran out yesterday', overdue: true, soon: false }
  return { phrase: `ran out ${dayText(endsOn)} (${-d} days ago)`, overdue: true, soon: false }
}

/**
 * The trainer's heads-up. Short title, because a phone's lock screen cuts it (the package notice
 * lost its end that way, 2026-11-07); the block's name goes in the body.
 */
export function programEndingNotice(
  clientName: string,
  programTitle: string,
  endsOn: string,
  today: string,
): { title: string; body: string } {
  const d = daysBetween(today, endsOn)
  const when = d === 0 ? 'today' : d === 1 ? 'tomorrow' : dayText(endsOn)
  return {
    title: `${clientName}: program ends ${when}`,
    body: `${programTitle}. Time to plan their next block.`,
  }
}
