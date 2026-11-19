'use client'

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { CheckIcon, CloudArrowUpIcon } from '@heroicons/react/24/outline'
import { logSet, type SetPayload, type SetType } from '@/app/actions/logging'
import { allQueued, drain, enqueue } from '@/lib/offline-queue'
import { kgToLb, lbToKg } from '@/lib/units'
import { STUDIO_TIME_ZONE } from '@/lib/utils'
import type { LastSession, LoggedSetRow, TemplateItemRow } from '@/lib/coaching-data'
import { prescriptionParts } from '@/lib/prescription'
import { RestTimer } from '@/components/workouts/rest-timer'
import { FormVideoUpload } from '@/components/workouts/form-video-upload'

// How long to wait before re-attempting a stuck outbox. Long enough not to hammer a dead
// connection, short enough that a set is on the server before the client leaves the gym.
const RETRY_MS = 15_000

// Set types. Only 'working' feeds volume, PRs and training balance — the rest are recorded
// so the log is honest without letting a 45lb warm-up count as training.
const SET_TYPE_LABEL: Record<SetType, string> = {
  working: 'Working set',
  warmup: 'Warm-up',
  drop: 'Drop set',
  failure: 'To failure',
}
const SET_TYPE_SHORT: Record<SetType, string> = { working: '', warmup: 'W', drop: 'D', failure: 'F' }
const SET_TYPE_STYLE: Record<SetType, string> = {
  working: 'text-subtle hover:bg-elevated',
  warmup: 'bg-warning/15 text-warning',
  drop: 'bg-accent/15 text-accent',
  failure: 'bg-danger/15 text-danger',
}
const CYCLE: SetType[] = ['working', 'warmup', 'drop', 'failure']
const nextSetType = (t: SetType): SetType => CYCLE[(CYCLE.indexOf(t) + 1) % CYCLE.length]

// Whole numbers only. Half-point RPE is a real thing, but not worth a second tap on a phone
// between sets — the column stores decimals if we ever want finer input.
const RPE_CHOICES = [6, 7, 8, 9, 10]

// Deterministic idempotency key. Derived from the item and set number rather than a random
// UUID on purpose: correcting a set you already logged must overwrite that row, not add a
// second one — and a replay from the outbox must be a no-op.
function setKey(itemId: string, setNumber: number): string {
  return `${itemId}:${setNumber}`
}

// "3 Aug · 8×135, 8×135, 6×135 lb" — dense on purpose. It's read between sets, at arm's
// length, by someone slightly out of breath. Identical weights collapse to one mention so
// the line stays scannable.
function formatLast(last: LastSession): string {
  // Pinned to the studio's clock, not the device's. Without it a set logged at 8pm ET
  // renders as the next day on a UTC server and today's date after hydration — the
  // date-drift and React #418 pair this codebase has already fixed twice.
  const when = new Date(last.performedAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: STUDIO_TIME_ZONE,
  })
  const weights = new Set(last.sets.map((s) => s.weightKg).filter((w): w is number => w != null))
  const oneWeight = weights.size === 1 ? kgToLb([...weights][0]) : null

  const parts = last.sets.map((s) => {
    const reps = s.reps ?? '—'
    if (oneWeight !== null) return String(reps)
    return s.weightKg == null ? String(reps) : `${reps}×${kgToLb(s.weightKg)}`
  })

  if (parts.length === 0) return when
  return oneWeight !== null
    ? `${when} · ${parts.join(', ')} @ ${oneWeight} lb`
    : `${when} · ${parts.join(', ')} lb`
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

// navigator.onLine doesn't exist on the server, so the server snapshot is "online" and the
// browser corrects it during hydration. useSyncExternalStore is the API built for exactly
// this — reading it in an effect instead would be a synchronous setState on mount.
function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  )
}

type Cell = {
  reps: string
  weightLb: string
  rpe: string
  setType: SetType
  done: boolean
  /**
   * saved = the server has it; pending = in flight; queued = waiting for signal;
   * failed = permanently rejected, and NOT in the outbox — the one state the client has to
   * be told about, because retrying will never fix it.
   */
  sync: 'saved' | 'pending' | 'queued' | 'idle' | 'failed'
}

type Cells = Record<string, Cell>

// Push everything the outbox is holding, and report how much is still waiting. Lives
// outside the component so the drain effect calls a plain async function rather than one
// that closes over setState.
async function flushOutbox(): Promise<number> {
  await drain(async (item) => {
    if (item.kind !== 'workout_log') return
    const res = await logSet(item.payload as SetPayload)
    // Throwing keeps the item queued for the next attempt. A non-retryable rejection
    // returns normally so it's dropped — one bad row must not block the whole outbox.
    if (!res.ok && res.retryable) throw new Error(res.error)
  })
  return (await allQueued()).length
}

function buildInitial(items: TemplateItemRow[], logged: LoggedSetRow[]): Cells {
  const byKey = new Map(logged.map((l) => [l.clientSetId, l]))
  const cells: Cells = {}
  for (const item of items) {
    for (let n = 1; n <= item.sets; n++) {
      const key = setKey(item.id, n)
      const prior = byKey.get(key)
      cells[key] = {
        reps: prior?.reps != null ? String(prior.reps) : '',
        weightLb: prior?.weightKg != null ? String(kgToLb(prior.weightKg)) : '',
        rpe: prior?.rpe != null ? String(prior.rpe) : '',
        setType: prior?.setType ?? 'working',
        done: prior ? prior.completed : false,
        sync: prior ? 'saved' : 'idle',
      }
    }
  }
  return cells
}

export function WorkoutLogger({
  assignmentId,
  items,
  logged,
  lastSessions,
  maxes = {},
  readOnly = false,
  clientId,
  canSendFormVideo = false,
}: {
  assignmentId: string
  items: TemplateItemRow[]
  logged: LoggedSetRow[]
  /** Keyed by exercise id — what this client last did for that movement. */
  lastSessions: Record<string, LastSession>
  /** Keyed by exercise id — their estimated max in kg, which a row's % of max is taken of. */
  maxes?: Record<string, number>
  readOnly?: boolean
  /** Whose workout this is, so the exercise link charts the right person's history. */
  clientId?: string
  /** Offer a form-check video per exercise. The person doing the work, not the trainer. */
  canSendFormVideo?: boolean
}) {
  const [cells, setCells] = useState<Cells>(() => buildInitial(items, logged))
  const online = useOnline()
  const [queuedCount, setQueuedCount] = useState(0)
  const [rest, setRest] = useState<{ endsAt: number; label: string } | null>(null)

  const patch = useCallback((key: string, next: Partial<Cell>) => {
    setCells((prev) => ({ ...prev, [key]: { ...prev[key], ...next } }))
  }, [])

  // Send one set. Anything the network refuses goes to the outbox instead of being lost —
  // that is the whole promise of logging in a basement gym with no signal.
  const send = useCallback(
    async (key: string, payload: SetPayload) => {
      patch(key, { sync: 'pending' })
      try {
        const res = await logSet(payload)
        if (res.ok) {
          patch(key, { sync: 'saved' })
          return
        }
        if (!res.retryable) {
          // Rejected outright (not signed in, not your workout, schema behind the app).
          // Queueing would retry forever, so this set is genuinely lost — say so on the row
          // rather than leaving a green tick over nothing.
          patch(key, { sync: 'failed' })
          return
        }
        throw new Error(res.error)
      } catch {
        await enqueue('workout_log', payload).catch(() => {})
        patch(key, { sync: 'queued' })
        setQueuedCount((n) => n + 1)
      }
    },
    [patch],
  )

  // Drain on mount, again the moment a connection returns, and on a timer for as long as
  // anything is still queued.
  //
  // The timer is not belt-and-braces. navigator.onLine only reports whether there is a
  // network interface, not whether requests actually succeed — a gym's captive wifi is
  // "online" and drops everything. Without a retry those sets sit in the outbox until the
  // client happens to reopen the screen, which is precisely the case this feature exists
  // to survive.
  //
  // The effect body only kicks off external work; state changes happen in the callback,
  // and the cancel latch stops a late drain from writing into an unmounted screen.
  // Show what's still sitting in the outbox before trying to send it. The cells were
  // initialised from the SERVER's copy, so a set logged offline and not yet synced would
  // otherwise render as an empty row — telling the client their set is gone at the exact
  // moment the outbox is holding it safely.
  useEffect(() => {
    let cancelled = false
    void allQueued().then((items) => {
      if (cancelled) return
      setCells((prev) => {
        const next = { ...prev }
        for (const item of items) {
          if (item.kind !== 'workout_log') continue
          const p = item.payload as SetPayload
          if (p.assignmentId !== assignmentId) continue
          const cell = next[p.clientSetId]
          if (!cell) continue
          next[p.clientSetId] = {
            ...cell,
            reps: p.reps != null ? String(p.reps) : cell.reps,
            weightLb: p.weightKg != null ? String(kgToLb(p.weightKg)) : cell.weightLb,
            rpe: p.rpe != null ? String(p.rpe) : cell.rpe,
            setType: p.setType ?? cell.setType,
            done: p.completed,
            sync: 'queued',
          }
        }
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [assignmentId])

  useEffect(() => {
    if (!online) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const attempt = () => {
      void flushOutbox().then((remaining) => {
        if (cancelled) return
        setQueuedCount(remaining)
        // Only claim "saved" once the outbox is actually empty. Marking every queued cell
        // saved after a partial drain would tell the client their set is safe on the
        // server when it is still sitting on their phone.
        if (remaining === 0) {
          setCells((prev) => {
            const next = { ...prev }
            for (const k of Object.keys(next)) {
              if (next[k].sync === 'queued') next[k] = { ...next[k], sync: 'saved' }
            }
            return next
          })
        } else {
          timer = setTimeout(attempt, RETRY_MS)
        }
      })
    }
    attempt()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [online])

  // Push a cell's current values. Split out of commit() because a set has to be re-sent
  // whenever it changes, not only when it is first ticked: correcting "10" to "9" after
  // ticking is the most ordinary thing a lifter does, and before this the correction lived
  // only in local state and vanished on reload.
  const sendCell = useCallback(
    (item: TemplateItemRow, setNumber: number, cell: Cell) => {
      const key = setKey(item.id, setNumber)
      const repsNum = cell.reps.trim() ? Number(cell.reps) : null
      const lbNum = cell.weightLb.trim() ? Number(cell.weightLb) : null
      const rpeNum = cell.rpe.trim() ? Number(cell.rpe) : null
      void send(key, {
        assignmentId,
        exerciseId: item.exerciseId,
        clientSetId: key,
        setNumber,
        reps: Number.isFinite(repsNum as number) ? (repsNum as number) : null,
        weightKg: Number.isFinite(lbNum as number) ? lbToKg(lbNum as number) : null,
        rpe: Number.isFinite(rpeNum as number) ? (rpeNum as number) : null,
        setType: cell.setType,
        completed: true,
      })
    },
    [assignmentId, send],
  )

  // Apply an edit and, if the set is already logged, push the corrected values — in that
  // order, from one merged cell.
  //
  // Every write goes through here on purpose. The obvious form, `patch(...)` followed by a
  // separate resend, is broken and looks fine: `patch` only *schedules* the state change, so
  // the resend still reads this render's cell and sends the value from BEFORE the tap. RPE
  // shipped that way and could never persist a rating; tapping a set type after ticking it
  // was simply dropped. Merging the patch by hand here is what makes the sent payload match
  // what the client just saw.
  //
  // Passing no patch (`{}`) is the plain "re-send what's on screen" case, used on blur so a
  // three-keystroke weight is one request, not three.
  const patchAndResend = useCallback(
    (item: TemplateItemRow, setNumber: number, next: Partial<Cell> = {}) => {
      const key = setKey(item.id, setNumber)
      const merged = { ...cells[key], ...next }
      // Optimistic: the tick flips on the press, before any network work. Waiting for a
      // round trip to confirm a rep count is exactly the latency that kills the feel.
      patch(key, next)
      // One payload builder for every edit path — they drifted apart once already when set
      // type and RPE were added to only one of them.
      if (merged.done) sendCell(item, setNumber, merged)
    },
    [cells, patch, sendCell],
  )

  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
        This workout has no exercises yet.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      {(!online || queuedCount > 0) && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning"
        >
          <CloudArrowUpIcon className="h-4 w-4 shrink-0" aria-hidden />
          {/* Lead with "saved on this phone" in both cases. That is the fact the client
              needs — their work is not lost — and it stays true whether the sync succeeds
              in one second or ten minutes. Claiming "syncing…" while a captive portal
              silently eats every request would be a promise we can't keep. */}
          {online
            ? `${queuedCount} ${queuedCount === 1 ? 'set' : 'sets'} saved on this phone — syncing…`
            : 'Offline — your sets are saved on this phone and will sync automatically.'}
        </p>
      )}

      {items.map((item) => (
        <section key={item.id} className="rounded-xl border border-border bg-card p-4">
          <header className="mb-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="min-w-0 truncate font-medium text-fg">
                {item.groupLabel && (
                  <span className="mr-1.5 rounded bg-brand/15 px-1.5 py-0.5 text-xs text-brand">
                    {item.groupLabel}
                  </span>
                )}
                {/* Tap the movement to see what it works and your own history on it. */}
                <Link
                  href={`/dashboard/exercises/${item.exerciseId}${clientId ? `?client=${clientId}` : ''}`}
                  className="underline decoration-border underline-offset-4 transition-colors hover:decoration-brand"
                >
                  {item.exerciseName}
                </Link>
              </h3>
              <span className="shrink-0 text-xs tabular-nums text-muted">
                {item.sets} × {item.reps || '—'}
                {item.weight ? ` · ${item.weight}` : ''}
                {item.restSeconds ? ` · ${item.restSeconds}s rest` : ''}
              </span>
            </div>
            {/* His targets for the row (O9 step 1): how heavy, how hard, how fast. A line of
                their own, not more on the right — that span already squeezes the name on a
                phone. With a recent max the percentage carries its load; without one (new to
                the lift, or 90 days away from it) the percentage and RPE stand alone. */}
            {(() => {
              const parts = prescriptionParts(item, maxes[item.exerciseId])
              return parts.length > 0 ? (
                <p className="mt-1 text-xs tabular-nums text-muted">{parts.join(' · ')}</p>
              ) : null
            })()}
            {/* What they did last time. Without this the client is guessing at their own
                history mid-set, and progressive overload is impossible to judge. */}
            {lastSessions[item.exerciseId] && (
              <p className="mt-1 text-xs tabular-nums text-subtle">
                Last · {formatLast(lastSessions[item.exerciseId])}
              </p>
            )}
          </header>

          <ul className="space-y-2">
            {Array.from({ length: item.sets }, (_, i) => i + 1).map((n) => {
              const key = setKey(item.id, n)
              const cell = cells[key]
              if (!cell) return null
              return (
                <li key={key} className="flex flex-wrap items-center gap-2">
                  {/* The set number doubles as the set-type control: tap to cycle
                      working -> warm-up -> drop -> failure. Hidden behind a tap the way
                      Hevy does it, because most sets are working sets and the row has no
                      room for a permanent selector on a 375px phone. */}
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => patchAndResend(item, n, { setType: nextSetType(cell.setType) })}
                    aria-label={`${item.exerciseName} set ${n} type: ${SET_TYPE_LABEL[cell.setType]}. Tap to change.`}
                    title={SET_TYPE_LABEL[cell.setType]}
                    className={`inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded text-xs font-medium tabular-nums transition-colors disabled:cursor-not-allowed ${SET_TYPE_STYLE[cell.setType]}`}
                  >
                    {cell.setType === 'working' ? n : SET_TYPE_SHORT[cell.setType]}
                  </button>

                  {/* flex-1, never w-full: this row wraps so the RPE line can drop below it,
                      and in a wrapping row a w-full input claims a whole line of its own. That
                      stacked every set four lines tall from 2026-08-14 to 2026-10-01. */}
                  <label className="sr-only" htmlFor={`${key}-reps`}>
                    {item.exerciseName} set {n} reps
                  </label>
                  <input
                    id={`${key}-reps`}
                    type="number"
                    inputMode="numeric"
                    disabled={readOnly}
                    value={cell.reps}
                    onChange={(e) => patch(key, { reps: e.target.value })}
                    onBlur={() => patchAndResend(item, n)}
                    placeholder="reps"
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-elevated px-3 text-base tabular-nums text-fg placeholder:text-subtle focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:opacity-60"
                  />

                  <label className="sr-only" htmlFor={`${key}-weight`}>
                    {item.exerciseName} set {n} weight in pounds
                  </label>
                  <input
                    id={`${key}-weight`}
                    type="number"
                    inputMode="decimal"
                    disabled={readOnly}
                    value={cell.weightLb}
                    onChange={(e) => patch(key, { weightLb: e.target.value })}
                    onBlur={() => patchAndResend(item, n)}
                    placeholder="lb"
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-elevated px-3 text-base tabular-nums text-fg placeholder:text-subtle focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:opacity-60"
                  />

                  <button
                    type="button"
                    disabled={readOnly}
                    aria-pressed={cell.done}
                    aria-label={`Mark ${item.exerciseName} set ${n} done`}
                    onClick={() => {
                      const marking = !cell.done
                      patchAndResend(item, n, { done: marking })
                      // Start resting the moment the set is checked off — the one moment a
                      // lifter reliably will not tap an extra button. Unchecking a set (a
                      // correction) should not start a timer.
                      if (marking && !readOnly && item.restSeconds) {
                        setRest({
                          endsAt: Date.now() + item.restSeconds * 1000,
                          label: item.exerciseName,
                        })
                      }
                    }}
                    className={`inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-[transform,background-color,border-color] duration-100 ease-out active:scale-90 disabled:cursor-not-allowed disabled:opacity-50 ${
                      cell.done
                        ? 'border-brand bg-brand text-brand-foreground'
                        : 'border-border text-subtle hover:border-border-strong hover:text-muted'
                    }`}
                  >
                    <CheckIcon className="h-5 w-5" aria-hidden />
                  </button>

                  {/* The one sync state worth a client's attention. queued/pending already
                      have the banner at the top; this set is not coming back on its own. */}
                  {cell.sync === 'failed' && (
                    <p role="alert" className="w-full pl-13 text-xs text-danger">
                      Couldn&rsquo;t save this set — reload and enter it again.
                    </p>
                  )}

                  {/* RPE only appears once the set is done — you can't rate an effort you
                      haven't made yet, and it keeps a third input off the row until then. */}
                  {cell.done && !readOnly && (
                    <div className="flex w-full items-center gap-1 pl-9">
                      <span className="text-[11px] uppercase tracking-wide text-subtle">RPE</span>
                      {RPE_CHOICES.map((v) => {
                        const active = cell.rpe === String(v)
                        return (
                          <button
                            key={v}
                            type="button"
                            aria-pressed={active}
                            aria-label={`${item.exerciseName} set ${n} RPE ${v}`}
                            // Tapping the active value clears it — rating is optional, and
                            // there must be a way back out of a mis-tap.
                            onClick={() => patchAndResend(item, n, { rpe: active ? '' : String(v) })}
                            className={`min-h-11 flex-1 cursor-pointer rounded text-xs tabular-nums transition-colors ${
                              active
                                ? 'bg-brand text-brand-foreground'
                                : 'bg-elevated text-muted hover:text-fg'
                            }`}
                          >
                            {v}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          {item.notes && <p className="mt-3 text-xs text-muted">{item.notes}</p>}

          {/* Per exercise, not per workout: "your knee caves on rep 3" is feedback about a
              movement, and a single video attached to the whole session would make the
              trainer guess which lift it was. */}
          {canSendFormVideo && (
            <FormVideoUpload
              assignmentId={assignmentId}
              templateItemId={item.id}
              exerciseName={item.exerciseName}
            />
          )}
        </section>
      ))}

      <RestTimer
        key={rest?.endsAt ?? 'idle'}
        endsAt={rest?.endsAt ?? null}
        label={rest?.label ?? null}
        onDismiss={() => setRest(null)}
        onExtend={(seconds) =>
          setRest((r) =>
            r
              ? // Extend from whichever is later: a timer that already expired should give a
                // full 15 seconds, not 15 seconds measured from a deadline in the past.
                { ...r, endsAt: Math.max(r.endsAt, Date.now()) + seconds * 1000 }
              : r,
          )
        }
      />
    </div>
  )
}
