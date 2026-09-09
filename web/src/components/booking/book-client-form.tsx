'use client'

import { useActionState, useState } from 'react'
import { createBooking, type ActionState } from '@/app/actions/booking'
import { Input, Label, MiniSubmit, selectClass } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'

type Client = { id: string; name: string; balance: number }
type Location = { id: string; name: string }

const DURATIONS = [30, 45, 60, 75, 90]

/**
 * The trainer puts a client in the diary himself — no request, no approval.
 *
 * Collapsed behind a summary because Today is a triage screen: what needs answering comes
 * first, and a permanently-open form with six fields would push the request queue down the
 * page to make room for something used a few times a day.
 */
export function BookClientForm({
  clients,
  locations,
}: {
  clients: Client[]
  locations: Location[]
}) {
  const [state, action] = useActionState<ActionState, FormData>(createBooking, undefined)
  const [minutes, setMinutes] = useState(60)
  const [startsAt, setStartsAt] = useState('')
  useActionRefresh(state)

  // datetime-local hands back wall-clock with no zone, and the end time is derived from it,
  // so both are computed as plain strings and the server reads them in the studio's zone.
  // Doing this arithmetic with Date() here would apply the BROWSER's offset — book from a
  // laptop still set to Pacific and every session lands three hours out.
  const endsAt = addMinutes(startsAt, minutes)

  if (clients.length === 0) return null

  return (
    <details className="mt-4 rounded-lg border border-border bg-elevated">
      <summary className="inline-flex min-h-11 w-full cursor-pointer list-none items-center px-4 text-sm text-accent transition-opacity hover:opacity-80">
        + Book a client in
      </summary>

      <form action={action} className="space-y-3 border-t border-border p-4">
        <div>
          <Label htmlFor="bk-client">Client</Label>
          <select id="bk-client" name="clientId" required className={selectClass} defaultValue="">
            <option value="" disabled>
              Pick a client
            </option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.balance} left
              </option>
            ))}
          </select>
          {/* Booking takes a credit immediately, so a zero balance fails in the database.
              Saying so up front beats letting him fill in a time and then bounce. */}
          <p className="mt-1 text-xs text-subtle">
            Booking uses one session credit straight away. A client on 0 needs credits first.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="min-w-[13rem] flex-1">
            <Label htmlFor="bk-start">Starts</Label>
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
            <select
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
            </select>
          </div>
        </div>
        <input type="hidden" name="endsAt" value={endsAt} />

        {locations.length > 0 && (
          <div>
            <Label htmlFor="bk-loc">Location</Label>
            <select id="bk-loc" name="locationId" className={selectClass} defaultValue="">
              <option value="">No location</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <Label htmlFor="bk-note">Note (optional)</Label>
          <Input id="bk-note" name="note" placeholder="Upper body — bring your belt" />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <MiniSubmit className="bg-brand text-brand-foreground hover:opacity-90">
            Book session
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
