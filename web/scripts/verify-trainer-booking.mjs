// Proves trainer-side scheduling: the trainer books a client in directly.
//
// Until 2026-09-09 every booking path acted on a request a CLIENT made. The roadmap had
// claimed "trainer-created bookings skip approval" since Phase 1; nothing implemented it.
// What this asserts:
//
//   - a CLIENT cannot call create_booking, however they shape the arguments — the RPC is
//     staff-gated in the database, not merely absent from their screen
//   - a trainer CAN, and it lands 'confirmed' with no approval step
//   - the credit comes off in the SAME transaction, so the roster balance and the ledger
//     never disagree
//   - booking a client with no credits fails and rolls the booking back — no orphan
//     session, no negative balance
//   - a client cannot be double-booked
//   - the TRAINER cannot be double-booked either, which request_booking never had to guard
//     because a human approved every request; removing approval removes that check
//   - a trainer cannot book someone who isn't on their roster
//   - a CLIENT's own request (request_booking) has to start in the future: until 2026-10-25 the
//     free-time form accepted a session weeks in the past and held a credit for it. So does the
//     trainer's booking, which went in confirmed, took the credit and told the client
//   - cancelling a trainer-booked session returns the credit, same as any other
//   - and a cancel tells the other side. Driven through lib/booking-cancel.ts — the body of the
//     cancelBooking action — signed in as the real trainer and client: a trainer's cancel
//     reaches the client (the guardian, for a family member) once; a client's reaches every
//     ACTIVE staff member once each, and never the canceller. Each says whether the credit came
//     back, which for a client's late cancel it did not, and none carries the reason typed.
//
// The client is one the suite makes (tb-client-<stamp>, signed in as itself), never the seed
// client: until 2026-10-27 this ran on client@untapped.dev and left 16 ledger rows on them every
// run, though it put the balance back. The last assertion compares every ledger, balance,
// booking and membership with how the run found them.
//
// Runs under tsx with --conditions=react-server: lib/booking-cancel.ts reaches lib/push.ts,
// which imports 'server-only'. The Resend and VAPID keys are cleared before that code loads,
// so a run never emails or pushes to anyone.
import { createClient } from '@supabase/supabase-js'

process.env.RESEND_API_KEY = ''
process.env.VAPID_PRIVATE_KEY = ''

const URL = 'http://127.0.0.1:54321'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
const mk = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0,
  fail = 0
const ok = (l, c) => {
  if (c) pass++
  else fail++
  console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`)
}

// Far enough out that nothing seeded collides with it.
const at = (dayOffset, hour) => {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + 400 + dayOffset)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}
const plusHour = (iso) => new Date(new Date(iso).getTime() + 3600_000).toISOString()

// A late cancel needs a session INSIDE the cancellation window, so it cannot live 400 days out.
// Its note is its stamp.
const LATE_NOTE = 'verify:trainer-booking late cancel'
// A session in the past, requested or booked, lives outside that window too, if a broken guard
// lets one through.
const PAST_NOTE = 'verify:trainer-booking in the past'
// Typed as a cancel reason. It must never reach a notification: those land on lock screens.
const REASON = 'Knee flared up again, sorry'
const KID = 'Cancel Kid'

async function run() {
  const client = mk(),
    trainer = mk()
  await trainer.auth.signInWithPassword({
    email: 'trainer@untapped.dev',
    password: 'devpassword123',
  })
  const { cancelBookingAndNotify } = await import('../src/lib/booking-cancel')
  const { formatDateTime } = await import('../src/lib/utils')

  const { data: t } = await admin
    .from('tenants')
    .select('id')
    .eq('slug', 'untapped-potential')
    .single()
  const tenantId = t.id
  let clientId = null
  const { data: tp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'trainer@untapped.dev')
    .single()
  const trainerId = tp.id
  const runStart = new Date().toISOString()
  const stamp = Date.now()

  const balance = async () => {
    const { data } = await admin
      .from('credit_balances')
      .select('balance')
      .eq('tenant_id', tenantId)
      .eq('client_id', clientId)
      .maybeSingle()
    return data?.balance ?? 0
  }
  // adjust_credits is staff-gated by has_tenant_role, which reads auth.uid() — so it must
  // be called as the TRAINER. The admin client has no auth.uid() and is refused, which is
  // the same reason a service-role read proves nothing about RLS.
  const setCredits = async (db, who, n) => {
    const { data: have } = await admin
      .from('credit_balances')
      .select('balance')
      .eq('tenant_id', tenantId)
      .eq('client_id', who)
      .maybeSingle()
    const delta = n - (have?.balance ?? 0)
    if (delta === 0) return
    const { error } = await db.rpc('adjust_credits', {
      _tenant: tenantId,
      _client: who,
      _amount: delta,
    })
    if (error) throw new Error(`could not set credits: ${error.message}`)
  }
  const setBalance = (n) => setCredits(trainer, clientId, n)

  const book = (db, args) => db.rpc('create_booking', { _tenant: tenantId, ...args })

  // Everything this suite books lives in a window 400+ days out, which nothing else touches,
  // plus the late session and anything in the past, stamped by their notes. Clearing at BOTH ends
  // matters: run twice without a db:reset and the second run collided with its own leftovers on
  // the happy path, so the suite only passed on a fresh database. A suite that only passes once
  // is a suite that stops being run. Notifications go first: deleting a booking only nulls
  // their link.
  const clearBookings = async () => {
    const [{ data: far }, { data: late }] = await Promise.all([
      admin
        .from('bookings')
        .select('id')
        .eq('tenant_id', tenantId)
        .gte('starts_at', at(-1, 0))
        .lte('starts_at', at(10, 0)),
      admin
        .from('bookings')
        .select('id')
        .eq('tenant_id', tenantId)
        .in('client_note', [LATE_NOTE, PAST_NOTE]),
    ])
    const ids = [...(far ?? []), ...(late ?? [])].map((b) => b.id)
    if (ids.length > 0) {
      await admin.from('notifications').delete().in('booking_id', ids)
      await admin.from('bookings').delete().in('id', ids)
    }
    // A cancel notice that lost its booking link would be in no list above.
    await admin
      .from('notifications')
      .delete()
      .eq('type', 'booking_cancelled')
      .is('booking_id', null)
      .gte('created_at', runStart)
      .in('recipient_id', [clientId, trainerId].filter(Boolean))
  }
  // The people this suite makes, by stamp: every one has a tb- address, and the family member
  // has her own name. Not by the ids collected along the way — a run that dies half-way still
  // gets swept, by this run's finally or the next run's start.
  // Logins too: the suite's own client signs in, and a profile outlives its login.
  const clearPeople = async () => {
    const { data: tb } = await admin.from('profiles').select('id, auth_user_id').like('email', 'tb-%@untapped.dev')
    const tbIds = (tb ?? []).map((p) => p.id)
    const { data: kids } = tbIds.length
      ? await admin.from('profiles').select('id').eq('full_name', KID).in('managed_by', tbIds)
      : { data: [] }
    const ids = [...(kids ?? []).map((p) => p.id), ...tbIds]
    if (ids.length === 0) return
    for (const p of tb ?? []) if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id)
    await admin.from('notifications').delete().in('recipient_id', ids)
    await admin.from('credit_ledger').delete().in('client_id', ids)
    await admin.from('credit_balances').delete().in('client_id', ids)
    await admin.from('tenant_members').delete().in('user_id', ids)
    await admin.from('profiles').delete().in('id', ids)
  }
  // What "as it found them" means: how long every ledger is, every balance, every booking and
  // notification, and who belongs to what.
  const dbState = async () => {
    const count = async (table) => (await admin.from(table).select('*', { count: 'exact', head: true })).count
    const { data: bal } = await admin.from('credit_balances').select('tenant_id, client_id, balance, expires_at').order('client_id')
    return JSON.stringify({
      ledger: await count('credit_ledger'),
      bookings: await count('bookings'),
      notifications: await count('notifications'),
      members: await count('tenant_members'),
      profiles: await count('profiles'),
      bal,
    })
  }
  await clearBookings()
  await clearPeople()
  const found = await dbState()

  // ---- the suite's own client ----------------------------------------------------------------
  const clientEmail = `tb-client-${stamp}@untapped.dev`
  const { data: made, error: madeErr } = await admin.auth.admin.createUser({
    email: clientEmail,
    password: 'devpassword123',
    email_confirm: true,
    user_metadata: { full_name: 'Booking Client' },
  })
  if (madeErr) throw new Error(`could not create the suite's client: ${madeErr.message}`)
  clientId = made.user.id
  await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: clientId, role: 'client', status: 'active' })
  const { data: signedIn } = await client.auth.signInWithPassword({ email: clientEmail, password: 'devpassword123' })
  ok('fixture: the suite signs in as a client of its own', signedIn?.user?.id === clientId)

  try {
    // ---- the gate -----------------------------------------------------------
    await setBalance(5)
    const s0 = at(0, 14)
    const asClient = await book(client, {
      _client: clientId,
      _location: null,
      _trainer: trainerId,
      _starts_at: s0,
      _ends_at: plusHour(s0),
      _note: null,
    })
    ok('client cannot call create_booking', !!asClient.error)
    ok(
      'client is refused for the right reason (not allowed)',
      /not allowed/i.test(asClient.error?.message ?? ''),
    )
    ok('the refused call created no booking', (await balance()) === 5)

    // ---- the happy path -----------------------------------------------------
    const before = await balance()
    const s1 = at(1, 14)
    const made = await book(trainer, {
      _client: clientId,
      _location: null,
      _trainer: trainerId,
      _starts_at: s1,
      _ends_at: plusHour(s1),
      _note: 'Upper body',
    })
    ok('trainer can book a client in', !made.error && !!made.data?.id)
    ok('it lands confirmed — no approval step', made.data?.status === 'confirmed')
    ok('the trainer note is stored', made.data?.client_note === 'Upper body')
    ok('one credit came off in the same transaction', (await balance()) === before - 1)

    const { data: ledger } = await admin
      .from('credit_ledger')
      .select('type, amount, note')
      .eq('booking_id', made.data.id)
    ok('the ledger records it as a booking deduct', ledger?.[0]?.type === 'booking_deduct')
    ok('the ledger says who booked it', /trainer/i.test(ledger?.[0]?.note ?? ''))

    // ---- double-booking the client -----------------------------------------
    const dupClient = await book(trainer, {
      _client: clientId,
      _location: null,
      _trainer: trainerId,
      _starts_at: s1,
      _ends_at: plusHour(s1),
      _note: null,
    })
    ok('cannot double-book the client', !!dupClient.error)

    // ---- double-booking the TRAINER ----------------------------------------
    // A second client at the same time is fine for the client-side guard and wrong in real
    // life: one trainer, one body. request_booking never needed this because a human saw
    // every request before confirming it.
    const { data: other } = await admin
      .from('profiles')
      .insert({ email: `tb-other-${stamp}@untapped.dev`, full_name: 'Other Client' })
      .select('id')
      .single()
    await admin
      .from('tenant_members')
      .insert({ tenant_id: tenantId, user_id: other.id, role: 'client', status: 'active' })
    await setCredits(trainer, other.id, 3)

    const dupTrainer = await book(trainer, {
      _client: other.id,
      _location: null,
      _trainer: trainerId,
      _starts_at: s1,
      _ends_at: plusHour(s1),
      _note: null,
    })
    ok('cannot double-book the trainer', !!dupTrainer.error)
    ok(
      'the trainer clash is reported as the trainer’s, not the client’s',
      /you already have a session/i.test(dupTrainer.error?.message ?? ''),
    )

    // A different hour for the same second client is fine — proves the guard is about the
    // overlap and not about the trainer having any booking at all that day.
    const s2 = at(1, 17)
    const otherOk = await book(trainer, {
      _client: other.id,
      _location: null,
      _trainer: trainerId,
      _starts_at: s2,
      _ends_at: plusHour(s2),
      _note: null,
    })
    ok('a non-overlapping session for another client is fine', !otherOk.error)

    // ---- no credits ---------------------------------------------------------
    await setBalance(0)
    const s3 = at(2, 14)
    const broke = await book(trainer, {
      _client: clientId,
      _location: null,
      _trainer: trainerId,
      _starts_at: s3,
      _ends_at: plusHour(s3),
      _note: null,
    })
    ok('booking a client with no credits fails', !!broke.error)
    ok('and it rolls back — balance stays 0', (await balance()) === 0)
    const { count } = await admin
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('client_id', clientId)
      .eq('starts_at', s3)
    ok('and no orphan booking was left behind', count === 0)

    // ---- someone else's client ---------------------------------------------
    const { data: outsider } = await admin
      .from('profiles')
      .insert({ email: `tb-outsider-${stamp}@untapped.dev`, full_name: 'Outsider' })
      .select('id')
      .single()
    const s4 = at(3, 14)
    const notMine = await book(trainer, {
      _client: outsider.id,
      _location: null,
      _trainer: trainerId,
      _starts_at: s4,
      _ends_at: plusHour(s4),
      _note: null,
    })
    ok('cannot book someone who is not on the roster', !!notMine.error)

    // ---- a client's request has to be in the future -------------------------
    // As the CLIENT, through request_booking, the function both the free-time form and the
    // slot picker post to. The first is the case found on 2026-10-25 (a request weeks back, at
    // 10 AM in the studio); the second is a picker slot that started while the tab sat open.
    await setBalance(3)
    const request = (startsAt) =>
      client.rpc('request_booking', {
        _tenant: tenantId,
        _location: null,
        _trainer: trainerId,
        _starts_at: startsAt,
        _ends_at: plusHour(startsAt),
        _note: PAST_NOTE,
        _client: clientId,
      })
    const weeksAgo = new Date(Date.now() - 24 * 86_400_000)
    weeksAgo.setUTCHours(14, 0, 0, 0)
    const old = await request(weeksAgo.toISOString())
    ok('a client cannot request a session weeks in the past', !!old.error)
    ok('…refused because it is in the past', /has to be in the future/i.test(old.error?.message ?? ''))
    const justGone = await request(new Date(Date.now() - 60_000).toISOString())
    ok('nor one that started a minute ago', /has to be in the future/i.test(justGone.error?.message ?? ''))
    ok('the refused requests held no credit', (await balance()) === 3)
    const { count: pastRows } = await admin
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('client_note', PAST_NOTE)
    ok('and left no booking behind', pastRows === 0)

    const s9 = at(9, 14)
    const ahead = await client.rpc('request_booking', {
      _tenant: tenantId,
      _location: null,
      _trainer: trainerId,
      _starts_at: s9,
      _ends_at: plusHour(s9),
      _note: null,
      _client: clientId,
    })
    ok('a request in the future still goes through', !ahead.error && ahead.data?.status === 'requested')
    ok('and holds its one credit', (await balance()) === 2)

    // ---- nor can the trainer book one --------------------------------------
    // create_booking had the same hole, with more behind it: a past time went in confirmed, took
    // the credit at once, and told the client about a session that was already over. A future
    // booking still working is the happy path above.
    await setBalance(3)
    const bookPast = (startsAt) =>
      book(trainer, {
        _client: clientId,
        _location: null,
        _trainer: trainerId,
        _starts_at: startsAt,
        _ends_at: plusHour(startsAt),
        _note: PAST_NOTE,
      })
    const oldBooking = await bookPast(weeksAgo.toISOString())
    ok('the trainer cannot book a client in weeks in the past', !!oldBooking.error)
    ok('…refused because it is in the past', /has to be in the future/i.test(oldBooking.error?.message ?? ''))
    const goneBooking = await bookPast(new Date(Date.now() - 60_000).toISOString())
    ok('nor into one that started a minute ago', /has to be in the future/i.test(goneBooking.error?.message ?? ''))
    ok('no credit came off for either', (await balance()) === 3)
    const { count: pastBooked } = await admin
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('client_note', PAST_NOTE)
    ok('and neither left a booking behind', pastBooked === 0)

    // ---- cancelling gives it back ------------------------------------------
    await setBalance(4)
    const s5 = at(4, 14)
    const keep = await book(trainer, {
      _client: clientId,
      _location: null,
      _trainer: trainerId,
      _starts_at: s5,
      _ends_at: plusHour(s5),
      _note: null,
    })
    const afterBook = await balance()
    await trainer.rpc('cancel_booking', { _booking: keep.data.id, _reason: 'test' })
    ok('cancelling a trainer-booked session returns the credit', (await balance()) === afterBook + 1)

    // ---- a session that didn't happen (O24, his call of 2026-11-07) ------------------------
    // Booked for real (the credit comes off), then its hour comes and goes: the times are moved
    // into the past, stamped so cleanup finds it. The trainer takes it out from the calendar
    // ("Didn't happen") and the credit comes back to where it was before the booking. The client
    // cancelling the same thing after the fact is a late cancel and gets nothing back.
    // cancel_booking always drew that line; the calendar was missing the trainer's button.
    const intoThePast = (id) =>
      admin
        .from('bookings')
        .update({
          starts_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
          ends_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
          client_note: PAST_NOTE,
        })
        .eq('id', id)
    await setBalance(4)
    const s6 = at(4, 15)
    const didntHappen = await book(trainer, { _client: clientId, _location: null, _trainer: trainerId, _starts_at: s6, _ends_at: plusHour(s6), _note: null })
    ok('(booking it takes the credit)', !didntHappen.error && (await balance()) === 3)
    await intoThePast(didntHappen.data.id)
    const takenOut = await trainer.rpc('cancel_booking', { _booking: didntHappen.data.id, _reason: null })
    ok(
      'a session that has already started can be taken out by the trainer — the credit comes back',
      !takenOut.error && (await balance()) === 4,
    )
    const s7 = at(4, 16)
    const skipped = await book(trainer, { _client: clientId, _location: null, _trainer: trainerId, _starts_at: s7, _ends_at: plusHour(s7), _note: null })
    await intoThePast(skipped.data.id)
    const byClientAfter = await client.rpc('cancel_booking', { _booking: skipped.data.id, _reason: null })
    ok(
      '…while the client cancelling one after it started is late, and gets nothing back',
      !byClientAfter.error && (await balance()) === 3,
    )

    // ---- logging a session that happened (O24 b) -------------------------------------------
    // Through lib/booking-change.ts, the body of the logPastSession action, as the real trainer;
    // the client reads their own bell. Everything is stamped PAST_NOTE so cleanup finds it.
    const { recordPastSessionAndNotify, moveBookingAndNotify } = await import('../src/lib/booking-change')
    const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString()
    const log = (startsAt, endsAt) =>
      recordPastSessionAndNotify(trainer, { tenantId, clientId, locationId: null, trainerId, startsAt, endsAt, note: PAST_NOTE })
    await setBalance(4)
    const logged = await log(hoursAgo(30), hoursAgo(29))
    const { data: loggedRow } = await admin.from('bookings').select('status').eq('id', logged.id ?? '').maybeSingle()
    ok('a session that happened but was never booked is logged — as done', !logged.error && loggedRow?.status === 'completed')
    ok('…and uses a credit, as a booking does', (await balance()) === 3)
    const { data: loggedBell } = await client.from('notifications').select('title, body').eq('type', 'session_recorded')
    ok('…and the client is told, with the credit it used', (loggedBell ?? []).some((n) => n.title === 'Your trainer logged a session' && /1 credit used/.test(n.body ?? '')))
    ok('the same time cannot be logged twice — a session that happened is in the way', /already has a session/.test((await log(hoursAgo(30), hoursAgo(29))).error ?? ''))
    ok('a time still ahead is booked, not logged', /has not come yet/.test((await log(new Date(Date.now() + 3600_000).toISOString(), new Date(Date.now() + 7200_000).toISOString())).error ?? ''))
    ok('only the last 90 days', /last 90 days/.test((await log(hoursAgo(24 * 91), hoursAgo(24 * 91 - 1))).error ?? ''))
    const byClientLog = await client.rpc('record_past_session', { _tenant: tenantId, _client: clientId, _location: null, _trainer: null, _starts_at: hoursAgo(50), _ends_at: hoursAgo(49), _note: PAST_NOTE })
    ok('a client cannot log one', /not allowed/.test(byClientLog.error?.message ?? ''))
    await setBalance(0)
    const brokeLog = await log(hoursAgo(54), hoursAgo(53))
    ok('with no credits left it is refused, and nothing is written', /insufficient credits/.test(brokeLog.error ?? '') && (await balance()) === 0)

    // ---- moving a session (O24 c) -----------------------------------------------------------
    await setBalance(4)
    const s8 = at(5, 10)
    const mv = await book(trainer, { _client: clientId, _location: null, _trainer: trainerId, _starts_at: s8, _ends_at: plusHour(s8), _note: PAST_NOTE })
    await admin.from('bookings').update({ reminder_sent_at: new Date().toISOString() }).eq('id', mv.data.id)
    const afterMvBook = await balance()
    const to = at(5, 12)
    const moved = await moveBookingAndNotify(trainer, { bookingId: mv.data.id, startsAt: to, endsAt: plusHour(to) })
    const { data: mvRow } = await admin.from('bookings').select('starts_at, ends_at, reminder_sent_at, status').eq('id', mv.data.id).single()
    ok('the trainer moves a confirmed session to another time', !moved.error && Date.parse(mvRow.starts_at) === Date.parse(to) && Date.parse(mvRow.ends_at) === Date.parse(plusHour(to)))
    ok('…the same session: no credit moves', (await balance()) === afterMvBook && mvRow.status === 'confirmed')
    ok('…and the reminder is re-armed for the new time', mvRow.reminder_sent_at === null)
    const { data: movedBell } = await client.from('notifications').select('body').eq('type', 'booking_moved')
    ok('…and the client is told the new time and the old', moved.toldClient === true && (movedBell ?? []).some((n) => /^Now .* \(was .*\)$/.test(n.body ?? '')))
    const clashAt = at(5, 15)
    await book(trainer, { _client: clientId, _location: null, _trainer: trainerId, _starts_at: clashAt, _ends_at: plusHour(clashAt), _note: PAST_NOTE })
    ok('it cannot land on another of their sessions', /already has a session/.test((await moveBookingAndNotify(trainer, { bookingId: mv.data.id, startsAt: clashAt, endsAt: plusHour(clashAt) })).error ?? ''))
    const byClientMove = await client.rpc('move_booking', { _booking: mv.data.id, _starts_at: at(5, 17), _ends_at: plusHour(at(5, 17)) })
    ok('a client cannot move one', /not allowed/.test(byClientMove.error?.message ?? ''))
    const toldBefore = (movedBell ?? []).length
    const back = await moveBookingAndNotify(trainer, { bookingId: mv.data.id, startsAt: hoursAgo(6), endsAt: hoursAgo(5) })
    const { data: movedBellAfter } = await client.from('notifications').select('id').eq('type', 'booking_moved')
    ok('moved into the past — held at another time — it is bookkeeping: nobody is told', !back.error && back.toldClient === false && (movedBellAfter ?? []).length === toldBefore)
    ok('…and it can then be marked done', !(await trainer.rpc('complete_booking', { _booking: mv.data.id })).error)
    ok('a session that is no longer confirmed cannot be moved', /cannot move a completed booking/.test((await moveBookingAndNotify(trainer, { bookingId: mv.data.id, startsAt: to, endsAt: plusHour(to) })).error ?? ''))

    // ---- a cancel tells the other side -------------------------------------
    // Through lib/booking-cancel.ts, the body of the cancelBooking action, signed in as the
    // real trainer and client. cancel_booking itself only moves the credit: telling people is
    // the action's job, which is why SQL that cancels in bulk sends one message of its own.
    const whenText = (iso) => `${formatDateTime(iso)} ET`
    const told = async (db, bookingId) => {
      const { data } = await db
        .from('notifications')
        .select('recipient_id, type, title, body')
        .eq('booking_id', bookingId)
      return data ?? []
    }
    const recipients = (rows) => rows.map((n) => n.recipient_id).sort()

    // A second active trainer, so "every staff member" cannot pass by telling only the first,
    // and an inactive one, who must hear nothing.
    const person = async (tag, fullName, status) => {
      const { data: p } = await admin
        .from('profiles')
        .insert({ email: `tb-${tag}-${stamp}@untapped.dev`, full_name: fullName })
        .select('id')
        .single()
      await admin
        .from('tenant_members')
        .insert({ tenant_id: tenantId, user_id: p.id, role: 'trainer', status })
      return p.id
    }
    const staff2 = await person('staff', 'Second Trainer', 'active')
    const formerStaff = await person('former', 'Former Trainer', 'inactive')
    const { data: staffRows } = await admin
      .from('tenant_members')
      .select('user_id')
      .eq('tenant_id', tenantId)
      .eq('status', 'active')
      .in('role', ['owner', 'trainer', 'admin'])
    const staffIds = (staffRows ?? []).map((m) => m.user_id).sort()
    ok(
      'fixture: two active staff members and an inactive one',
      staffIds.includes(trainerId) && staffIds.includes(staff2) && !staffIds.includes(formerStaff),
    )
    const { data: me } = await admin.from('profiles').select('full_name').eq('id', clientId).single()
    const clientName = me.full_name

    // The trainer cancels: the client is told, once, on their own bell.
    await setBalance(5)
    const sA = at(5, 14)
    const byTrainer = await book(trainer, {
      _client: clientId,
      _location: null,
      _trainer: trainerId,
      _starts_at: sA,
      _ends_at: plusHour(sA),
      _note: null,
    })
    const aBefore = await balance()
    const aRes = await cancelBookingAndNotify(trainer, byTrainer.data.id, REASON)
    ok('a trainer cancel goes through the action body', !aRes.error)
    ok(
      'it reads back from the ledger that the credit came back',
      aRes.creditReturned === true && (await balance()) === aBefore + 1,
    )
    const aAll = await told(admin, byTrainer.data.id)
    ok(
      'a trainer cancel creates exactly one notification, for the client',
      aAll.length === 1 && aAll[0].recipient_id === clientId,
    )
    const [aSeen] = await told(client, byTrainer.data.id)
    ok('the client sees it on their own bell', aSeen?.type === 'booking_cancelled')
    ok('it says who cancelled', aSeen?.title === 'Your trainer cancelled your session')
    ok(
      'it says when, in studio time, and that the credit is back',
      (aSeen?.body ?? '').startsWith(whenText(sA)) &&
        /your credit has been restored$/.test(aSeen?.body ?? ''),
    )
    ok('the trainer is not told about his own cancel', (await told(trainer, byTrainer.data.id)).length === 0)

    // The client cancels in time: every active staff member is told, once each.
    const sB = at(6, 14)
    const byClient = await book(trainer, {
      _client: clientId,
      _location: null,
      _trainer: trainerId,
      _starts_at: sB,
      _ends_at: plusHour(sB),
      _note: null,
    })
    const bBefore = await balance()
    const bRes = await cancelBookingAndNotify(client, byClient.data.id, REASON)
    ok('a client cancel goes through the action body', !bRes.error)
    ok(
      'in time: the credit comes back, and the action reads that',
      bRes.creditReturned === true && (await balance()) === bBefore + 1,
    )
    const bTo = recipients(await told(admin, byClient.data.id))
    ok(
      'a client cancel tells every active staff member, once each',
      JSON.stringify(bTo) === JSON.stringify(staffIds),
    )
    ok('…the second trainer included', bTo.filter((id) => id === staff2).length === 1)
    ok('…not the inactive one', !bTo.includes(formerStaff))
    ok('…and not the client who cancelled', !bTo.includes(clientId))
    const bSeen = await told(trainer, byClient.data.id)
    ok(
      'the trainer sees one on his own bell',
      bSeen.length === 1 && bSeen[0].type === 'booking_cancelled',
    )
    ok('it names the client', bSeen[0]?.title === `${clientName} cancelled a session`)
    ok(
      'it says when, and that the credit came back',
      (bSeen[0]?.body ?? '').startsWith(whenText(sB)) && /credit returned$/.test(bSeen[0]?.body ?? ''),
    )
    ok('the client is not told about their own cancel', (await told(client, byClient.data.id)).length === 0)

    // The client cancels LATE, inside the cancellation window, so cancel_booking keeps the
    // credit. The trainer must be told that. Built so a notifier that assumed every client
    // cancel gives the credit back would say the wrong thing here, and fail.
    const { data: tenantRow } = await admin
      .from('tenants')
      .select('policies')
      .eq('id', tenantId)
      .single()
    const windowHours = Number(tenantRow.policies?.cancellation_window_hours ?? 24)
    let lateStart = null
    for (let h = 2; h < Math.min(windowHours, 22) && !lateStart; h++) {
      const when = new Date(Date.now() + h * 3600_000)
      when.setUTCMinutes(0, 0, 0)
      const s = when.toISOString()
      const { count: clash } = await admin
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('client_id', clientId)
        .in('status', ['requested', 'confirmed'])
        .lt('starts_at', plusHour(s))
        .gt('ends_at', s)
      if (!clash) lateStart = s
    }
    ok(`fixture: a free hour inside the ${windowHours}h cancellation window`, !!lateStart)
    let late = null
    if (lateStart) {
      // No trainer on it, so it cannot clash with his real diary.
      late = await book(trainer, {
        _client: clientId,
        _location: null,
        _trainer: null,
        _starts_at: lateStart,
        _ends_at: plusHour(lateStart),
        _note: LATE_NOTE,
      })
      const cBefore = await balance()
      const cRes = await cancelBookingAndNotify(client, late.data.id, REASON)
      ok('a late client cancel goes through', !cRes.error)
      ok(
        'late: the credit stays forfeited, and the action reads that',
        cRes.creditReturned === false && (await balance()) === cBefore,
      )
      const cSeen = await told(trainer, late.data.id)
      ok(
        'the trainer is told it was late and the credit was not returned',
        cSeen.length === 1 && /late cancellation, credit not returned$/.test(cSeen[0]?.body ?? ''),
      )
    }

    // A family member has no login: their guardian is told, about them by name. And when the
    // guardian cancels for them, staff hear who cancelled whose session.
    const { data: kid, error: kidErr } = await client.rpc('add_dependent', {
      _tenant: tenantId,
      _full_name: KID,
    })
    ok('fixture: the client adds a family member', !kidErr && !!kid)
    await setCredits(trainer, kid, 3)
    const sD = at(7, 14)
    const kidByTrainer = await book(trainer, {
      _client: kid,
      _location: null,
      _trainer: trainerId,
      _starts_at: sD,
      _ends_at: plusHour(sD),
      _note: null,
    })
    await cancelBookingAndNotify(trainer, kidByTrainer.data.id, REASON)
    const dAll = await told(admin, kidByTrainer.data.id)
    ok(
      "a trainer cancel of a family member's session tells the guardian, once",
      dAll.length === 1 && dAll[0].recipient_id === clientId,
    )
    const [dSeen] = await told(client, kidByTrainer.data.id)
    ok(
      '…on the guardian’s own bell, by the family member’s name',
      dSeen?.title === `Your trainer cancelled ${KID}'s session`,
    )

    const sE = at(8, 14)
    const kidByGuardian = await book(trainer, {
      _client: kid,
      _location: null,
      _trainer: trainerId,
      _starts_at: sE,
      _ends_at: plusHour(sE),
      _note: null,
    })
    const eRes = await cancelBookingAndNotify(client, kidByGuardian.data.id, REASON)
    ok('the guardian can cancel for them', !eRes.error)
    ok(
      "a guardian's cancel tells every active staff member, once each",
      JSON.stringify(recipients(await told(admin, kidByGuardian.data.id))) === JSON.stringify(staffIds),
    )
    const [eSeen] = await told(trainer, kidByGuardian.data.id)
    ok(
      '…naming who cancelled, and whose session it was',
      eSeen?.title === `${clientName} cancelled ${KID}'s session`,
    )

    // The reason stays on the booking, and off every notice: push puts these on lock screens.
    const cancelled = [byTrainer, byClient, late, kidByTrainer, kidByGuardian].filter((r) => r?.data?.id).map((r) => r.data.id)
    const { data: notices } = await admin
      .from('notifications')
      .select('title, body')
      .in('booking_id', cancelled)
    ok(
      'no notification carries the cancel reason',
      (notices ?? []).length > 0 &&
        notices.every((n) => !`${n.title} ${n.body ?? ''}`.includes(REASON)),
    )
    const { data: kept } = await admin.from('bookings').select('cancel_reason').in('id', cancelled)
    ok(
      'the reason is kept on the booking, where it belongs',
      (kept ?? []).length === cancelled.length && kept.every((r) => r.cancel_reason === REASON),
    )
  } finally {
    // ---- cleanup, by stamp ----------------------------------------------------
    await clearBookings()
    await clearPeople()
  }
  ok('everyone else is as the suite found them: ledgers, balances, bookings, notifications, memberships', (await dbState()) === found)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
