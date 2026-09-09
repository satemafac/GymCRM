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
//   - cancelling a trainer-booked session returns the credit, same as any other
import { createClient } from '@supabase/supabase-js'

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

async function run() {
  const client = mk(),
    trainer = mk()
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({
    email: 'trainer@untapped.dev',
    password: 'devpassword123',
  })

  const { data: t } = await admin
    .from('tenants')
    .select('id')
    .eq('slug', 'untapped-potential')
    .single()
  const tenantId = t.id
  const { data: cp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'client@untapped.dev')
    .single()
  const clientId = cp.id
  const { data: tp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'trainer@untapped.dev')
    .single()
  const trainerId = tp.id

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

  // Everything this suite books lives in a window 400+ days out, which nothing else touches.
  // Clearing it at BOTH ends matters: run twice without a db:reset and the second run
  // collided with its own leftovers on the happy path, so the suite only passed on a fresh
  // database. A suite that only passes once is a suite that stops being run.
  const clearWindow = async () => {
    await admin
      .from('bookings')
      .delete()
      .eq('tenant_id', tenantId)
      .gte('starts_at', at(-1, 0))
      .lte('starts_at', at(10, 0))
  }
  await clearWindow()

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
    .insert({ email: `tb-other-${Date.now()}@untapped.dev`, full_name: 'Other Client' })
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
    .insert({ email: `tb-outsider-${Date.now()}@untapped.dev`, full_name: 'Outsider' })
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

  // ---- cleanup ------------------------------------------------------------
  await clearWindow()
  await admin.from('tenant_members').delete().eq('user_id', other.id)
  await admin.from('profiles').delete().in('id', [other.id, outsider.id])

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
