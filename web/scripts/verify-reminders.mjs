// Session reminders (20261026000001): claim_due_session_reminders against the local database,
// as the roles that really call it — the service role, which is what the hourly cron runs as,
// and the signed-in trainer and client, who must not be able to call it at all.
//
// What must hold (the rule, written out in the migration):
//   * a reminder goes out three hours before the studio's free-cancellation window closes —
//     the window read per studio, as cancel_booking reads it — and never at night: a time from
//     9 PM to 8 AM moves back to 8 PM the evening before;
//   * only 'confirmed' bookings are reminded — never requested, cancelled, declined, completed
//     or no-show;
//   * a missed run is caught up by the next one while cancelling is still free, never after,
//     and never for a session starting within two hours;
//   * a session confirmed less than 12 hours before its reminder time is never reminded — the
//     booking or approval message has just told them, and that IS the reminder;
//   * a booking is claimed once: a second run, or two runs at the same moment, gets nothing more;
//   * one tenant's claim never reaches another's bookings;
//   * the bell row it leads to is readable by the client it is for.
//
// When a reminder is due depends on the time of day, so each claim here is given a zone chosen
// to put "now" where the case needs it: about noon for the ordinary cases (nothing near them is
// night), about 8:30 PM to prove a night-time reminder really moves to the evening. The quiet
// hours themselves are pinned with fixed Eastern times through _session_reminder_due_at.
//
// Everything lives in three tenants made for the run (slug 'verify-reminders…') and is removed
// in a `finally` by that stamp, along with any left by a run that died — so it passes twice in a
// row on the same database. Nothing is mailed: the claim sends nothing, and this never calls the
// route.
import { createClient } from '@supabase/supabase-js'

const BASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const admin = createClient(BASE, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const mk = () => createClient(BASE, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

const STAMP = 'VERIFY-REMINDERS'
const SLUG = 'verify-reminders'

let pass = 0,
  fail = 0
const ok = (l, c) => {
  if (c) pass++
  else fail++
  console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`)
}

const H = 3_600_000
const at = (hours) => new Date(Date.now() + hours * H).toISOString()

async function cleanup() {
  await admin.from('notifications').delete().like('title', `${STAMP}%`)
  // Bookings and locations cascade from their tenant.
  await admin.from('tenants').delete().like('slug', `${SLUG}%`)
  await admin.from('profiles').delete().like('full_name', `${STAMP}%`)
}

// A fixed-offset zone in which "now" reads `localHour` o'clock (Etc/GMT signs are inverted).
function zoneAt(localHour) {
  const k = ((((localHour - new Date().getUTCHours()) % 24) + 24 + 12) % 24) - 12
  return k === 0 ? 'Etc/GMT' : `Etc/GMT${k > 0 ? '-' : '+'}${Math.abs(k)}`
}

async function run() {
  await cleanup()
  try {
    const { data: tenants, error: tErr } = await admin
      .from('tenants')
      .insert([
        // Every row names its policies: a bulk insert sends null, not the default, for a key
        // only some rows carry. `{}` is the 24-hour default, as cancel_booking reads it.
        { name: `${STAMP} studio`, slug: SLUG, policies: {} },
        // A six-hour window: reminded nine hours ahead, where a 24-hour studio would wait.
        { name: `${STAMP} other`, slug: `${SLUG}-other`, policies: { cancellation_window_hours: 6 } },
        { name: `${STAMP} evening`, slug: `${SLUG}-evening`, policies: {} },
      ])
      .select('id, slug')
    if (tErr) throw tErr
    const tenantId = tenants.find((t) => t.slug === SLUG).id
    const otherId = tenants.find((t) => t.slug === `${SLUG}-other`).id
    const eveningId = tenants.find((t) => t.slug === `${SLUG}-evening`).id
    const NOON = zoneAt(12)
    const EVENING = zoneAt(20)

    const { data: loc, error: lErr } = await admin
      .from('locations')
      .insert({ tenant_id: tenantId, name: `${STAMP} Main Studio`, slug: 'main' })
      .select('id')
      .single()
    if (lErr) throw lErr
    const { data: person, error: pErr } = await admin
      .from('profiles')
      .insert({ full_name: `${STAMP} client` })
      .select('id')
      .single()
    if (pErr) throw pErr

    // A 24-hour window: reminded at starts - 27h, free to cancel until starts - 24h.
    // label -> [status, starts in (hours), confirmed how long before it starts (hours), tenant, due?]
    const cases = {
      'free until 2.5h from now, reminder time just passed': ['confirmed', 26.5, 168, tenantId, true],
      'reminder time half an hour away: not yet': ['confirmed', 27.5, 168, tenantId, false],
      'a missed run caught up while cancelling is still free': ['confirmed', 25, 168, tenantId, true],
      'the window has closed: no "cancel by" message': ['confirmed', 23.5, 168, tenantId, false],
      'starting within 2 hours': ['confirmed', 1.5, 168, tenantId, false],
      'already past': ['confirmed', -3, 168, tenantId, false],
      'requested, never approved': ['requested', 26.5, 168, tenantId, false],
      cancelled: ['cancelled', 26.5, 168, tenantId, false],
      declined: ['declined', 26.5, 168, tenantId, false],
      completed: ['completed', 26.5, 168, tenantId, false],
      no_show: ['no_show', 26.5, 168, tenantId, false],
      // Its reminder time was half an hour ago, 27 hours before it starts.
      'confirmed 6h before its reminder time: the booking message was the reminder': ['confirmed', 26.5, 33, tenantId, false],
      'confirmed 13h before its reminder time: reminded': ['confirmed', 26.5, 40, tenantId, true],
      // The six-hour studio, claimed separately: reminded at starts - 9h.
      'six-hour window, 8.5h ahead: reminded': ['confirmed', 8.5, 168, otherId, true],
      'six-hour window, 26.5h ahead: not yet, though a 24-hour studio would remind it': ['confirmed', 26.5, 168, otherId, false],
      // Claimed at about 8:30 PM local: its reminder time (starts - 27h) falls about 10 PM, so it
      // moves back to 8 PM — already passed. Without the move it would not be due for 90 minutes.
      'a 10 PM reminder moved back to 8 PM the same evening': ['confirmed', 28.5, 168, eveningId, true],
    }
    const rows = Object.entries(cases).map(([label, [status, starts, told, tenant]]) => ({
      tenant_id: tenant,
      client_id: person.id,
      location_id: tenant === tenantId ? loc.id : null,
      starts_at: at(starts),
      ends_at: at(starts + 1),
      status,
      client_note: label,
      created_at: at(starts - told),
      updated_at: at(starts - told),
    }))
    const { data: made, error: bErr } = await admin.from('bookings').insert(rows).select('id, client_note')
    if (bErr) throw bErr
    const idOf = Object.fromEntries(made.map((b) => [b.client_note, b.id]))

    // A request made a week ago and approved just now: the approval was the news. updated_at is
    // the set_updated_at trigger's stamp, as on a real approve_booking.
    const { data: req } = await admin
      .from('bookings')
      .insert({
        tenant_id: tenantId,
        client_id: person.id,
        starts_at: at(26.5),
        ends_at: at(27.5),
        status: 'requested',
        client_note: 'approved just now',
        created_at: at(-168),
        updated_at: at(-168),
      })
      .select('id')
      .single()
    await admin.from('bookings').update({ status: 'confirmed' }).eq('id', req.id)

    // ---- who may claim -----------------------------------------------------------------
    const trainer = mk()
    const client = mk()
    await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
    await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
    const claimArgs = { _tenant: tenantId, _time_zone: NOON }
    const asTrainer = await trainer.rpc('claim_due_session_reminders', claimArgs)
    ok('a signed-in trainer CANNOT claim reminders', !!asTrainer.error)
    const asClient = await client.rpc('claim_due_session_reminders', claimArgs)
    ok('a signed-in client CANNOT claim reminders', !!asClient.error)
    const asAnon = await mk().rpc('claim_due_session_reminders', claimArgs)
    ok('anonymous CANNOT claim reminders', !!asAnon.error)
    const dueAtArgs = { _starts_at: at(30), _window_hours: 24, _time_zone: 'America/New_York' }
    ok('nor work out reminder times', !!(await client.rpc('_session_reminder_due_at', dueAtArgs)).error)
    const { count: stillUnmarked } = await admin
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .not('reminder_sent_at', 'is', null)
    ok('…and none of those refused calls marked anything', stillUnmarked === 0)

    // ---- the reminder time, at fixed Eastern times --------------------------------------
    const dueAt = async (startsAt, windowHours) => {
      const { data, error } = await admin.rpc('_session_reminder_due_at', {
        _starts_at: startsAt,
        _window_hours: windowHours,
        _time_zone: 'America/New_York',
      })
      if (error) throw error
      return new Date(data).toISOString()
    }
    ok('a 6 PM session with a 24-hour window: reminded at 3 PM the day before', (await dueAt('2026-11-10T23:00:00Z', 24)) === '2026-11-09T20:00:00.000Z')
    ok('a 7 AM session: 4 AM moves back to 8 PM the evening before', (await dueAt('2026-11-10T12:00:00Z', 24)) === '2026-11-09T01:00:00.000Z')
    ok('an 11:30 PM session: 8:30 PM stays', (await dueAt('2026-11-11T04:30:00Z', 24)) === '2026-11-10T01:30:00.000Z')
    ok('12:30 AM: 9:30 PM moves back to 8 PM', (await dueAt('2026-11-11T05:30:00Z', 24)) === '2026-11-10T01:00:00.000Z')
    ok('8:00 AM exactly is daytime', (await dueAt('2026-11-10T16:00:00Z', 24)) === '2026-11-09T13:00:00.000Z')
    ok(
      'across the clock change, 8 PM is 8 PM on the wall clock (Sat Oct 31 is still daylight time)',
      (await dueAt('2026-11-02T12:00:00Z', 24)) === '2026-11-01T00:00:00.000Z',
    )
    ok("a 48-hour window: three hours before it closes", (await dueAt('2026-11-10T23:00:00Z', 48)) === '2026-11-08T20:00:00.000Z')
    ok('no window: three hours before the session', (await dueAt('2026-11-10T23:00:00Z', 0)) === '2026-11-10T20:00:00.000Z')

    // ---- the rule, as the cron runs it (service role) ----------------------------------
    // Two runs at the same moment: between them, each due booking exactly once.
    const [a, b] = await Promise.all([
      admin.rpc('claim_due_session_reminders', claimArgs),
      admin.rpc('claim_due_session_reminders', claimArgs),
    ])
    ok('the service role claims', !a.error && !b.error)
    const other = await admin.rpc('claim_due_session_reminders', { _tenant: otherId, _time_zone: NOON })
    const evening = await admin.rpc('claim_due_session_reminders', { _tenant: eveningId, _time_zone: EVENING })
    ok('…in each studio', !other.error && !evening.error)
    const mine = [...(a.data ?? []), ...(b.data ?? [])]
    const claimed = [...mine, ...(other.data ?? []), ...(evening.data ?? [])]
    const claimedIds = claimed.map((r) => r.booking_id)
    ok('two overlapping runs never hand out the same booking twice', new Set(claimedIds).size === claimedIds.length)

    for (const [label, [, , , , due]] of Object.entries(cases)) {
      ok(`${due ? 'reminded' : 'not reminded'}: ${label}`, claimedIds.includes(idOf[label]) === due)
    }
    ok('not reminded: a request approved just now (the approval told them)', !claimedIds.includes(req.id))
    ok('exactly the due sessions were claimed', claimedIds.length === Object.values(cases).filter((c) => c[4]).length)
    ok(
      "one studio's claim reaches none of another's bookings",
      mine.every((r) => !idOf['six-hour window, 8.5h ahead: reminded'] || r.booking_id !== idOf['six-hour window, 8.5h ahead: reminded']) &&
        (other.data ?? []).every((r) => r.booking_id === idOf['six-hour window, 8.5h ahead: reminded']),
    )

    const first = claimed.find((r) => r.booking_id === idOf['free until 2.5h from now, reminder time just passed'])
    ok('the claim names the location', first?.location_name === `${STAMP} Main Studio`)
    ok('…and the client and start time', first?.client_id === person.id && !!first?.starts_at)
    ok(
      '…and when free cancellation ends: 24 hours before it starts',
      !!first && Date.parse(first.starts_at) - Date.parse(first.free_until) === 24 * H,
    )
    const six = claimed.find((r) => r.booking_id === idOf['six-hour window, 8.5h ahead: reminded'])
    ok("…and for the six-hour studio, six", !!six && Date.parse(six.starts_at) - Date.parse(six.free_until) === 6 * H)
    ok('…and carries no note', first && !('client_note' in first))

    const { data: marked } = await admin.from('bookings').select('id, reminder_sent_at').in('tenant_id', [tenantId, otherId, eveningId])
    const markedIds = marked.filter((m) => m.reminder_sent_at).map((m) => m.id).sort()
    ok('what was claimed is what was marked', JSON.stringify(markedIds) === JSON.stringify([...claimedIds].sort()))

    const again = await admin.rpc('claim_due_session_reminders', claimArgs)
    ok('a second run claims nothing', !again.error && (again.data ?? []).length === 0)
    // ---- the bell row it leads to -----------------------------------------------------
    // Written by the service role (notifySessionReminder -> pushInApp), read by the client's
    // own session, which is how the bell reads it.
    const { data: cp } = await admin.from('profiles').select('id').eq('email', 'client@untapped.dev').single()
    const { error: nErr } = await admin.from('notifications').insert({
      tenant_id: tenantId,
      recipient_id: cp.id,
      type: 'session_reminder',
      title: `${STAMP} Your session is tomorrow`,
      booking_id: idOf['free until 2.5h from now, reminder time just passed'],
    })
    ok("the 'session_reminder' notification type exists", !nErr)
    const { data: bell } = await client.from('notifications').select('id').like('title', `${STAMP}%`)
    ok('the client reads their reminder on their own bell', (bell ?? []).length === 1)
    const { data: trainerBell } = await trainer.from('notifications').select('id').like('title', `${STAMP}%`)
    ok("…and the trainer does not see the client's", (trainerBell ?? []).length === 0)
  } finally {
    await cleanup()
    const { count } = await admin.from('tenants').select('id', { count: 'exact', head: true }).like('slug', `${SLUG}%`)
    ok('cleaned up: no test tenant left behind', count === 0)
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch(async (e) => {
  console.error(e)
  process.exit(1)
})
