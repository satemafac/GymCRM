'use client'

import { useActionState, useState } from 'react'
import { bookClientIn, type ActionState } from '@/app/actions/booking'
import { Input, Label, MiniSubmit, Select, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { describeSlot, describeSpan, weeklyDates, type SeriesEnd } from '@/lib/weekly-series'
import { cn } from '@/lib/utils'

type Client = { id: string; name: string; balance: number }
type Location = { id: string; name: string }

const DURATIONS = [30, 45, 60, 75, 90]

const ENDS: { value: SeriesEnd; label: string }[] = [
  { value: 'credits', label: 'When their credits run out' },
  { value: 'count', label: 'After a number of sessions' },
  { value: 'date', label: 'On a date' },
]

/**
 * The trainer puts a client in the diary himself — no request, no approval. Once, or every
 * week (O5): "Repeat weekly" books the same slot each week, the way he described it, "like a
 * recurring Teams meeting".
 *
 * Collapsed behind a summary because Today is a triage screen: what needs answering comes
 * first, and a permanently-open form with six fields would push the request queue down the
 * page to make room for something used a few times a day.
 *
 * Every field holds its own state: React resets a form once its action has run, refused or not
 * (CLAUDE.md), and the refusals here — a clash, no credits — only the server can see.
 */
export function BookClientForm({
  clients,
  locations,
  defaultClientId,
  summary = '+ Book a client in',
}: {
  clients: Client[]
  locations: Location[]
  /** A client's own page books that client: the picker starts on them. */
  defaultClientId?: string
  summary?: string
}) {
  const [state, action] = useActionState<ActionState, FormData>(bookClientIn, undefined)
  const [clientId, setClientId] = useState(defaultClientId ?? '')
  const [minutes, setMinutes] = useState(60)
  const [startsAt, setStartsAt] = useState('')
  const [locationId, setLocationId] = useState('')
  const [note, setNote] = useState('')
  const [weekly, setWeekly] = useState(false)
  const [ends, setEnds] = useState<SeriesEnd>('credits')
  const [count, setCount] = useState('8')
  const [untilOn, setUntilOn] = useState('')
  useActionRefresh(state)

  // datetime-local hands back wall-clock with no zone, and the end time is derived from it,
  // so both are computed as plain strings and the server reads them in the studio's zone.
  // Doing this arithmetic with Date() here would apply the BROWSER's offset — book from a
  // laptop still set to Pacific and every session lands three hours out.
  const endsAt = addMinutes(startsAt, minutes)

  const balance = clients.find((c) => c.id === clientId)?.balance ?? 0
  const firstOn = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(startsAt) ? startsAt.slice(0, 10) : ''
  const preview =
    weekly && clientId && firstOn
      ? weeklyDates({ firstOn, ends, count: Number(count) || 0, untilOn: untilOn || null, credits: balance })
      : null
  const n = preview?.dates.length ?? 0

  if (clients.length === 0) return null

  return (
    <details className="mt-4 rounded-lg border border-border bg-elevated">
      <summary className="inline-flex min-h-11 w-full cursor-pointer list-none items-center px-4 text-sm text-accent transition-opacity hover:opacity-80">
        {summary}
      </summary>

      {/* With every field in state, React's reset has nothing to restore and only undoes the
          checkbox and radios — their defaults stay where they were on first render. A refused
          weekly booking came back reading "Repeat weekly" unticked over the weekly fields, and
          the next try would have booked one session. So the reset is cancelled. */}
      <form action={action} onReset={(e) => e.preventDefault()} className="space-y-3 border-t border-border p-4">
        <div>
          <Label htmlFor="bk-client">Client</Label>
          <Select
            id="bk-client"
            name="clientId"
            required
            className={selectClass}
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          >
            <option value="" disabled>
              Pick a client
            </option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.balance} left
              </option>
            ))}
          </Select>
          {/* Booking takes a credit immediately, so a zero balance fails in the database.
              Saying so up front beats letting him fill in a time and then bounce. */}
          <p className="mt-1 text-xs text-subtle">
            {weekly
              ? 'Each week uses a credit when it is booked, so a series stops where their credits do.'
              : 'Booking uses one session credit straight away. A client on 0 needs credits first.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="min-w-[13rem] flex-1">
            <Label htmlFor="bk-start">{weekly ? 'First session' : 'Starts'}</Label>
            <Input
              id="bk-start"
              name="startsAt"
              type="datetime-local"
              required
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </div>
          <div className="w-28">
            <Label htmlFor="bk-mins">Length</Label>
            <Select
              id="bk-mins"
              className={selectClass}
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
            >
              {DURATIONS.map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </Select>
          </div>
        </div>
        <input type="hidden" name="endsAt" value={endsAt} />
        <input type="hidden" name="minutes" value={minutes} />

        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-fg">
          <input
            type="checkbox"
            name="repeat"
            value="weekly"
            checked={weekly}
            onChange={(e) => setWeekly(e.target.checked)}
            className="h-5 w-5 cursor-pointer accent-brand"
          />
          Repeat weekly
        </label>

        {weekly && (
          <fieldset className="space-y-2 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm text-muted">Ends</legend>
            {ENDS.map((o) => (
              <label key={o.value} className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 text-sm text-fg">
                <input
                  type="radio"
                  name="ends"
                  value={o.value}
                  checked={ends === o.value}
                  onChange={() => setEnds(o.value)}
                  className="h-5 w-5 cursor-pointer accent-brand"
                />
                <span>{o.label}</span>
                {o.value === 'count' && ends === 'count' && (
                  <Input
                    aria-label="Number of sessions"
                    name="count"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={52}
                    required
                    value={count}
                    onChange={(e) => setCount(e.target.value)}
                    className="w-24"
                  />
                )}
                {o.value === 'date' && ends === 'date' && (
                  <Input
                    aria-label="Last date"
                    name="untilOn"
                    type="date"
                    required
                    min={firstOn || undefined}
                    value={untilOn}
                    onChange={(e) => setUntilOn(e.target.value)}
                    className="w-44"
                  />
                )}
              </label>
            ))}
          </fieldset>
        )}

        {locations.length > 0 && (
          <div>
            <Label htmlFor="bk-loc">Location</Label>
            <Select
              id="bk-loc"
              name="locationId"
              className={selectClass}
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
            >
              <option value="">No location</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div>
          <Label htmlFor="bk-note">Note (optional)</Label>
          <Input
            id="bk-note"
            name="note"
            placeholder="Upper body — bring your belt"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {/* What the button will do, before it does it. Only the server can see a clash, so this
            is the weeks it will try; the result says which, if any, it skipped. */}
        {preview && (
          <p className={cn('text-sm', n > 0 ? 'text-muted' : 'text-danger')}>
            {n > 0
              ? `${n} ${n === 1 ? 'session' : 'sessions'}, ${describeSlot(firstOn, startsAt.slice(11, 16))}: ${describeSpan(preview.dates)}.${
                  preview.stoppedBy === 'credits' && ends !== 'credits'
                    ? ` That is all ${balance === 1 ? 'the credit' : `the ${balance} credits`} they have.`
                    : ''
                }`
              : balance === 0
                ? 'They have no credits left — add some first.'
                : 'No week falls before that end date.'}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
            {weekly ? (n > 1 ? `Book ${n} sessions` : 'Book weekly sessions') : 'Book session'}
          </MiniSubmit>
          {/* "ET" is what every other time in the app says — notifications, emails and the
              schedule all render `formatDateTime(...) + ' ET'`. Deriving a label from the
              tz string instead was both inconsistent and wrong: JSX ate the space and it
              rendered "New Yorktime". */}
          <span className="text-xs text-subtle">
            Times are ET. They&rsquo;ll be told straight away.
          </span>
        </div>

        {state?.error && <p className="text-sm text-danger">{state.error}</p>}
        {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
      </form>
    </details>
  )
}

/**
 * "2026-09-12T17:30" + 60 -> "2026-09-12T18:30", by calendar arithmetic on the string.
 *
 * Deliberately not `new Date(v).getTime() + ms`: a datetime-local value carries no offset,
 * so Date parses it in the browser's zone and formatting it back would shift the wall-clock
 * time for anyone whose laptop is not on studio time. Minutes are the only unit that can
 * roll here, and Date.UTC does the day/month/year carrying without ever touching a zone.
 */
function addMinutes(value: string, minutes: number): string {
  if (!value) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!m) return ''
  const [, y, mo, d, h, mi] = m.map(Number) as unknown as number[]
  const t = Date.UTC(y, mo - 1, d, h, mi) + minutes * 60_000
  const out = new Date(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${out.getUTCFullYear()}-${pad(out.getUTCMonth() + 1)}-${pad(out.getUTCDate())}` +
    `T${pad(out.getUTCHours())}:${pad(out.getUTCMinutes())}`
  )
}
