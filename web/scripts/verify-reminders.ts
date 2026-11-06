// Session reminders (20261026000001) — everything that does not need a database: the words and
// the deadline they quote,
// the guardian wording, studio time on a UTC server, what a reminder must never carry, the
// claim function's shape and grants as written in the migration, and the cron's locked door.
// WHICH bookings are due is decided in SQL; verify-reminders.mjs drives that against the local
// database.
//
// Run under TZ=UTC (the npm script sets it), the production condition. A 9 PM Eastern session
// is 01:00 the next day in UTC, so a reminder that read dates in the runtime's zone would call
// a session tomorrow "the day after" — and no laptop in Eastern time would ever show it.
// Run with --conditions=react-server so the cron route's `server-only` imports load.
import { readFileSync, existsSync } from 'node:fs'

// Never mail anyone from a suite, whatever the shell carries.
delete process.env.RESEND_API_KEY
delete process.env.CRON_SECRET

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

async function run() {
  const { reminderDay, sessionReminder, freeUntilText, CANCEL_HINT } = await import('../src/lib/session-reminder')
  // ICU may put a narrow no-break space before AM/PM; compare what a reader sees.
  const n = (x: string | null | undefined) => (x ?? '').replace(/\u202f/g, ' ')
  const { sessionReminderHtml } = await import('../src/lib/email')

  // ---- the production condition ----------------------------------------------------------
  ok('this runs in UTC, as production does', new Date(2026, 0, 1).getTimezoneOffset() === 0)

  // ---- "tomorrow" is the studio's tomorrow -----------------------------------------------
  // Mon Oct 26, 7 PM ET (23:00Z) -> Tue Oct 27, 9 PM ET (Wed 01:00Z): UTC dates are two apart.
  const monEvening = new Date('2026-10-26T23:00:00Z')
  ok(
    'a 9 PM session the next evening is "tomorrow", though UTC puts it two dates on',
    reminderDay('2026-10-28T01:00:00Z', monEvening) === 'tomorrow',
  )
  // Mon Oct 26, 11 PM ET (Tue 03:00Z) -> Tue Oct 27, 7 AM ET (Tue 11:00Z): same UTC date.
  ok(
    'a 7 AM session asked about at 11 PM is "tomorrow", though UTC says today',
    reminderDay('2026-10-27T11:00:00Z', new Date('2026-10-27T03:00:00Z')) === 'tomorrow',
  )
  ok(
    'a run catching up in the morning calls an evening session "today"',
    reminderDay('2026-10-26T22:00:00Z', new Date('2026-10-26T14:00:00Z')) === 'today',
  )
  ok(
    'anything further reads as the weekday, in studio time',
    reminderDay('2026-10-29T01:00:00Z', monEvening) === 'on Wednesday',
  )

  // ---- the message -----------------------------------------------------------------------
  // A 6 PM Tuesday session with a 24-hour window: free to cancel until 6 PM Monday, reminded at
  // 3 PM Monday (the claim's time, three hours before the window closes).
  const own = sessionReminder({
    startsAt: '2026-10-27T22:00:00Z',
    now: new Date('2026-10-26T19:00:00Z'),
    locationName: 'Main Studio',
    freeUntil: '2026-10-26T22:00:00Z',
  })
  ok('the time is studio time with its zone named', n(own.whenText) === 'Tue, Oct 27, 6:00 PM ET')
  ok('the client is told it is theirs, and when', own.title === 'Your session is tomorrow')
  ok(
    'the body says when, where, and until when cancelling keeps the credit',
    n(own.body) === "Tue, Oct 27, 6:00 PM ET · Main Studio. Can't make it? Cancel by 6:00 PM today to keep your credit.",
  )
  ok('…and hands the email that same deadline', n(own.freeUntilText) === '6:00 PM today')

  const noWindow = sessionReminder({
    startsAt: '2026-10-27T22:00:00Z',
    now: new Date('2026-10-27T19:00:00Z'),
    freeUntil: '2026-10-27T22:00:00Z',
  })
  ok('no window (free until it starts): just how to cancel', n(noWindow.body) === `Tue, Oct 27, 6:00 PM ET. ${CANCEL_HINT}`)
  ok('…and no deadline for the email', noWindow.freeUntilText === null)
  ok('the way to cancel is in the app', CANCEL_HINT === "Can't make it? Cancel in the app.")

  const noPlace = sessionReminder({
    startsAt: '2026-10-27T22:00:00Z',
    now: new Date('2026-10-26T19:00:00Z'),
    locationName: null,
    freeUntil: '2026-10-26T22:00:00Z',
  })
  ok('no location: no dangling separator', n(noPlace.body).startsWith('Tue, Oct 27, 6:00 PM ET. Can'))
  const blank = sessionReminder({
    startsAt: '2026-10-27T22:00:00Z',
    now: new Date('2026-10-26T19:00:00Z'),
    locationName: '   ',
    freeUntil: '2026-10-26T22:00:00Z',
  })
  ok('a blank location name counts as none', blank.body === noPlace.body)

  // The deadline is read on the studio's clock and calendar, on a UTC server.
  ok(
    'a 9 PM deadline asked about at 6 PM is "today", though UTC puts it on the next date',
    n(freeUntilText('2026-10-27T01:00:00Z', new Date('2026-10-26T22:00:00Z'))) === '9:00 PM today',
  )
  // A 7 AM Tuesday session: free until 7 AM Monday, so reminded the evening before that —
  // 8 PM Sunday — never at 4 AM. Then the session is two days off and the deadline tomorrow.
  const early = sessionReminder({
    startsAt: '2026-10-27T11:00:00Z',
    now: new Date('2026-10-26T00:00:00Z'),
    freeUntil: '2026-10-26T11:00:00Z',
  })
  ok('an early session reminded the evening before reads "on Tuesday"', early.title === 'Your session is on Tuesday')
  ok('…with "cancel by 7:00 AM tomorrow"', n(early.body).endsWith('Cancel by 7:00 AM tomorrow to keep your credit.'))

  // The clocks go back on Sun Nov 1 2026: 6 PM ET on the 2nd is 23:00Z, not 22:00Z.
  const afterDst = sessionReminder({
    startsAt: '2026-11-02T23:00:00Z',
    now: new Date('2026-11-01T20:00:00Z'),
    freeUntil: '2026-11-01T23:00:00Z',
  })
  ok('across the clock change 6 PM is still 6 PM', n(afterDst.whenText) === 'Mon, Nov 2, 6:00 PM ET')
  ok('…and still "tomorrow"', afterDst.dayText === 'tomorrow')
  ok('…and so is its deadline', n(afterDst.freeUntilText) === '6:00 PM today')

  // ---- a family member's reminder goes to the guardian, about them ----------------------
  const kid = sessionReminder({
    startsAt: '2026-10-27T22:00:00Z',
    now: new Date('2026-10-26T19:00:00Z'),
    locationName: 'Main Studio',
    forName: 'Mia',
    freeUntil: '2026-10-26T22:00:00Z',
  })
  ok('the guardian is told whose session it is', kid.title === "Mia's session is tomorrow")
  ok('…with the same when and where', kid.body === own.body)

  // ---- the email -------------------------------------------------------------------------
  const html = n(
    sessionReminderHtml({
      tenantName: 'Untapped Potential',
      dayText: own.dayText,
      whenText: own.whenText,
      freeUntilText: own.freeUntilText,
      locationName: 'Main Studio',
    }),
  )
  ok('the email says whose, with whom, and when', html.includes('Your session with Untapped Potential is tomorrow:'))
  ok('…the studio time', html.includes('<strong>Tue, Oct 27, 6:00 PM ET</strong>'))
  ok('…where', html.includes(' at <strong>Main Studio</strong>.'))
  ok('…until when cancelling is free', html.includes("Can't make it? Cancel in the app by <strong>6:00 PM today</strong>"))
  ok('…and what happens after', html.includes('counts as a late cancellation'))
  ok('…with a way in', html.includes('/dashboard'))
  const noWindowHtml = sessionReminderHtml({ tenantName: 'Studio', dayText: 'tomorrow', whenText: 'x', freeUntilText: null })
  ok('with no window the email just says how to cancel, and no deadline', noWindowHtml.includes("Can't make it? Cancel in the app —") && !noWindowHtml.includes('late cancellation'))
  const sneaky = sessionReminderHtml({ tenantName: 'Evil <script>x</script>', dayText: 'tomorrow', whenText: 'x', freeUntilText: null, locationName: 'A & B' })
  ok("a studio's or a location's name never becomes markup", !sneaky.includes('<script>') && sneaky.includes('A &#38; B'))
  const kidHtml = sessionReminderHtml({
    tenantName: 'Untapped Potential',
    dayText: kid.dayText,
    whenText: kid.whenText,
    freeUntilText: kid.freeUntilText,
    forName: 'Mia',
  })
  ok("the guardian's email names the family member", kidHtml.includes("Mia's session with Untapped Potential is tomorrow:"))
  ok('no location: no "at"', !kidHtml.includes(' at <strong>'))

  // ---- what a reminder must never carry -------------------------------------------------
  // It lands on a lock screen and in an inbox preview. Nothing that builds one is even
  // handed a note, a weight or an injury — and the claim returns nothing that could be.
  const migration = readFileSync('supabase/migrations/20261026000001_session_reminders.sql', 'utf8')
  const returns = /returns table \(([^)]*)\)/.exec(migration)?.[1] ?? ''
  const cols = returns
    .split(',')
    .map((c) => c.trim().split(/\s+/)[0])
    .filter(Boolean)
  ok(
    'the claim returns the booking, the client, the time and the place — nothing else',
    cols.join(',') === 'booking_id,client_id,starts_at,location_name,free_until',
  )
  const builders = readFileSync('src/lib/session-reminder.ts', 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
  ok('the message builder takes no note, weight or injury', !/note|weight|limitation|injur/i.test(builders))
  const emailSrc = readFileSync('src/lib/email.ts', 'utf8')
  const reminderEmail = emailSrc.slice(emailSrc.indexOf('export function sessionReminderHtml'))
  const reminderCode = reminderEmail.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
  ok('…nor does the email', !/note|weight|limitation|injur/i.test(reminderCode))
  const notifySrc = readFileSync('src/lib/notifications.ts', 'utf8')
  const notify = notifySrc.slice(notifySrc.indexOf('export async function notifySessionReminder'))
  ok('…nor the notification, which reads no note from the booking', !/client_note|trainer_note|limitations|weight_kg/.test(notify))

  // ---- the claim, as written -------------------------------------------------------------
  // The behaviour is verify-reminders.mjs's; these hold the parts a typo would quietly break.
  ok('the claim is SECURITY DEFINER with an empty search_path', /security definer\s+set search_path = ''/.test(migration))
  ok(
    'nobody but the service role may claim',
    /revoke execute on function public\.claim_due_session_reminders\(uuid, text\) from public, anon, authenticated;/.test(migration) &&
      /grant execute on function public\.claim_due_session_reminders\(uuid, text\) to service_role;/.test(migration) &&
      /revoke execute on function public\._session_reminder_due_at\(timestamptz, integer, text\) from public, anon, authenticated;/.test(migration),
  )
  ok('claimed and marked in one statement', /update public\.bookings b\s+set reminder_sent_at = now\(\)/.test(migration))
  ok("the enum gains 'session_reminder'", migration.includes("add value if not exists 'session_reminder'"))
  ok("the notification is written with that type", notify.includes("type: 'session_reminder'"))

  // ---- check-in reminders: the evening of the due day (20261106000001, O20a) ---------------
  const { dueDayText } = await import('../src/lib/check-in-reminder')
  // 7:30 PM Eastern on Thu Nov 5 is 00:30 UTC on Fri Nov 6: the old wording read the server's
  // calendar and called a check-in due today "yesterday".
  const sevenThirty = new Date('2026-11-06T00:30:00Z')
  ok('a check-in due today, reminded at 7:30 PM, says "today", though UTC is already tomorrow', dueDayText('2026-11-05', sevenThirty) === 'today')
  ok('one due the day before says "yesterday"', dueDayText('2026-11-04', sevenThirty) === 'yesterday')
  ok('and older ones count the studio\'s days', dueDayText('2026-11-02', sevenThirty) === '3 days ago')
  const checkInMigration = readFileSync('supabase/migrations/20261106000001_check_in_reminders_evening.sql', 'utf8')
  ok(
    'the check-in claim waits for 7 PM on the due day, on the studio clock',
    /_now := now\(\) at time zone coalesce\(_tz, 'America\/New_York'\)/.test(checkInMigration) &&
      checkInMigration.includes("and _now >= c.due_on + time '19:00'"),
  )
  ok(
    '…and stays service-role only',
    /revoke execute on function public\.claim_due_check_in_reminders\(uuid\) from public, anon, authenticated;/.test(checkInMigration) &&
      /grant execute on function public\.claim_due_check_in_reminders\(uuid\) to service_role;/.test(checkInMigration),
  )
  const checkInRoute = readFileSync('src/app/api/cron/check-ins/route.ts', 'utf8')
  ok('the cron words the due day on the studio calendar, not the server\'s', checkInRoute.includes('dueDayText(') && !/new Date\(\)\.get(FullYear|Month|Date)/.test(checkInRoute))

  // ---- the cron ---------------------------------------------------------------------------
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { crons: { path: string; schedule: string }[] }
  ok(
    'the cron runs hourly',
    vercel.crons.some((c) => c.path === '/api/cron/session-reminders' && c.schedule === '0 * * * *'),
  )
  ok('…at a route that exists', existsSync('src/app/api/cron/session-reminders/route.ts'))
  ok(
    'the check-in cron runs hourly, so 7 PM is caught on the studio clock',
    vercel.crons.some((c) => c.path === '/api/cron/check-ins' && c.schedule === '0 * * * *'),
  )

  const { GET } = await import('../src/app/api/cron/session-reminders/route')
  const { NextRequest } = await import('next/server')
  const url = 'http://localhost/api/cron/session-reminders'
  // A door left open goes on to build the service-role client, which has no URL here and
  // throws — that counts as "not refused", not as a crash.
  const status = async (headers?: Record<string, string>) => {
    try {
      return (await GET(new NextRequest(url, { headers }))).status
    } catch {
      return 'got past the secret check'
    }
  }
  ok('with CRON_SECRET unset it fails CLOSED', (await status({ authorization: 'Bearer undefined' })) === 401)
  process.env.CRON_SECRET = 'verify-secret'
  ok('no authorization header: refused', (await status()) === 401)
  ok('the wrong secret: refused', (await status({ authorization: 'Bearer wrong' })) === 401)
  delete process.env.CRON_SECRET

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
