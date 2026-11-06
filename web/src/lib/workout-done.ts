// The words of a "workout finished" notice (O21) — pure, so verify:workout-done can read them.
//
// What it says: who, which workout, how long, how many sets. Never a weight, a rep count or the
// note the client typed at the end: a notice lands on a lock screen, and how a client felt about
// their squats is theirs to tell him in the app.

export type DoneSet = { performed_at: string; completed: boolean | null }

/** "42 min · 18 sets", "18 sets" when it cannot tell how long, "No sets logged" when none were. */
export function workoutDoneBody(sets: DoneSet[]): string {
  const done = sets.filter((s) => s.completed !== false)
  if (done.length === 0) return 'No sets logged'
  const count = `${done.length} ${done.length === 1 ? 'set' : 'sets'}`
  const times = done.map((s) => Date.parse(s.performed_at)).filter(Number.isFinite)
  // First set to last, as the client's own consistency view measures a session. One set, or all
  // at the same moment (a workout logged after the fact), has no length worth stating.
  const minutes = times.length > 1 ? Math.round((Math.max(...times) - Math.min(...times)) / 60_000) : 0
  return minutes > 0 ? `${minutes} min · ${count}` : count
}

export function workoutDoneTitle(clientName: string, workoutTitle: string): string {
  return `${clientName} finished ${workoutTitle}`
}
