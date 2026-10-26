// Session reminders (20261026000001): claim_due_session_reminders against the local database,
// as the roles that really call it — the service role, which is what the hourly cron runs as,
// and the signed-in trainer and client, who must not be able to call it at all.
//
// What must hold (the rule, written out in the migration):
//   * only 'confirmed' bookings are reminded — never requested, cancelled, declined, completed
//     or no-show;
//   * a session is claimed once it starts within 24 hours, and not before;
//   * a missed run is caught up by the next one, but never for a session past or starting
//     within two hours;
//   * a session confirmed less than 36 hours before it starts is never reminded — the booking
//     or approval message has just told them, and that IS the reminder;
//   * a booking is claimed once: a second run, or two runs at the same moment, gets nothing more;
//   * one tenant's claim never reaches another's bookings;
//   * the bell row it leads to is readable by the client it is for.
//
// Everything lives in two tenants made for the run (slug 'verify-reminders…') and is removed in
// a `finally` by that stamp, along with any left by a run that died — so it passes twice in a
// row on the same database. Nothing is mailed: the claim sends nothing, and this never calls
// the route.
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

async function run() {
  await cleanup()
  try {
    const { data: tenants, error: tErr } = await admin
      .from('tenants')
      .insert([
        { name: `${STAMP} studio`, slug: SLUG },
        { name: `${STAMP} other`, slug: `${SLUG}-other` },
      ])
      .select('id, slug')
    if (tErr) throw tErr
    const tenantId = tenants.find((t) => t.slug === SLUG).id
    const otherId = tenants.find((t) => t.slug !== SLUG).id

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

    // label -> [status, starts in (hours), confirmed how long before it starts (hours), tenant, due?]
    const cases = {
      'confirmed, 23.5h ahead, booked a week before': ['confirmed', 23.5, 168, tenantId, true],
      'confirmed, 24.5h ahead: not yet': ['confirmed', 24.5, 168, tenantId, false],
      'confirmed, 5h ahead — a missed run is caught up': ['confirmed', 5, 168, tenantId, true],
      'confirmed, 1.5h ahead: too late to remind': ['confirmed', 1.5, 168, tenantId, false],
      'confirmed, already past': ['confirmed', -3, 168, tenantId, false],
      'requested, never approved': ['requested', 23.5, 168, tenantId, false],
      cancelled: ['cancelled', 23.5, 168, tenantId, false],
      declined: ['declined', 23.5, 168, tenantId, false],
      completed: ['completed', 23.5, 168, tenantId, false],
      no_show: ['no_show', 23.5, 168, tenantId, false],
      'booked 30h ahead: the booking message was the reminder': ['confirmed', 23.5, 30, tenantId, false],
      'booked 40h ahead: reminded': ['confirmed', 23.5, 40, tenantId, true],
      "another tenant's session": ['confirmed', 23.5, 168, otherId, false],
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

    // A request made a week ago and approved just now, 23.5 hours before it starts: the
    // approval was the news. updated_at is the set_updated_at trigger's stamp, as on a real
    // approve_booking.
    const { data: req } = await admin
      .from('bookings')
      .insert({
        tenant_id: tenantId,
        client_id: person.id,
        starts_at: at(23.5),
        ends_at: at(24.5),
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
    const asTrainer = await trainer.rpc('claim_due_session_reminders', { _tenant: tenantId })
    ok('a signed-in trainer CANNOT claim reminders', !!asTrainer.error)
    const asClient = await client.rpc('claim_due_session_reminders', { _tenant: tenantId })
    ok('a signed-in client CANNOT claim reminders', !!asClient.error)
    const asAnon = await mk().rpc('claim_due_session_reminders', { _tenant: tenantId })
    ok('anonymous CANNOT claim reminders', !!asAnon.error)
    const { count: stillUnmarked } = await admin
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .not('reminder_sent_at', 'is', null)
    ok('…and none of those refused calls marked anything', stillUnmarked === 0)

    // ---- the rule, as the cron runs it (service role) ----------------------------------
    // Two runs at the same moment: between them, each due booking exactly once.
    const [a, b] = await Promise.all([
      admin.rpc('claim_due_session_reminders', { _tenant: tenantId }),
      admin.rpc('claim_due_session_reminders', { _tenant: tenantId }),
    ])
    ok('the service role claims', !a.error && !b.error)
    const claimed = [...(a.data ?? []), ...(b.data ?? [])]
    const claimedIds = claimed.map((r) => r.booking_id)
    ok('two overlapping runs never hand out the same booking twice', new Set(claimedIds).size === claimedIds.length)

    for (const [label, [, , , , due]] of Object.entries(cases)) {
      ok(`${due ? 'reminded' : 'not reminded'}: ${label}`, claimedIds.includes(idOf[label]) === due)
    }
    ok('not reminded: a request approved just now (the approval told them)', !claimedIds.includes(req.id))
    ok('exactly the due sessions were claimed', claimedIds.length === Object.values(cases).filter((c) => c[4]).length)

    const first = claimed.find((r) => r.booking_id === idOf['confirmed, 23.5h ahead, booked a week before'])
    ok('the claim names the location', first?.location_name === `${STAMP} Main Studio`)
    ok('…and the client and start time', first?.client_id === person.id && !!first?.starts_at)
    ok('…and carries no note', first && !('client_note' in first))

    const { data: marked } = await admin.from('bookings').select('id, reminder_sent_at').eq('tenant_id', tenantId)
    const markedIds = marked.filter((m) => m.reminder_sent_at).map((m) => m.id).sort()
    ok('what was claimed is what was marked', JSON.stringify(markedIds) === JSON.stringify([...claimedIds].sort()))

    const again = await admin.rpc('claim_due_session_reminders', { _tenant: tenantId })
    ok('a second run claims nothing', !again.error && (again.data ?? []).length === 0)

    const { data: otherRow } = await admin
      .from('bookings')
      .select('reminder_sent_at')
      .eq('id', idOf["another tenant's session"])
      .single()
    ok("another tenant's booking is untouched by this tenant's claim", otherRow.reminder_sent_at === null)

    // ---- the bell row it leads to -----------------------------------------------------
    // Written by the service role (notifySessionReminder -> pushInApp), read by the client's
    // own session, which is how the bell reads it.
    const { data: cp } = await admin.from('profiles').select('id').eq('email', 'client@untapped.dev').single()
    const { error: nErr } = await admin.from('notifications').insert({
      tenant_id: tenantId,
      recipient_id: cp.id,
      type: 'session_reminder',
      title: `${STAMP} Your session is tomorrow`,
      booking_id: idOf['confirmed, 23.5h ahead, booked a week before'],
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
