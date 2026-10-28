// Weekly sessions (O5): create_booking_series and stop_booking_series (20261014000002), as the
// real roles — the trainer and the client, signed in — against the local database.
//
// What must hold:
//   * only staff book a series, only for someone on the roster, and only from a future date;
//   * every week is at the same time on the studio's wall clock — the series here crosses the
//     November clock change, so adding seven days of hours would put the later weeks an hour out;
//   * each week takes a credit when it is booked, every kind of series stops when the credits
//     do, and a series that books nothing leaves nothing behind;
//   * a week that clashes — the client's own session, the trainer's, his time off — is skipped,
//     never double-booked, and a "number of sessions" series still gets its number;
//   * the form's preview (lib/weekly-series.ts) names the same weeks the database books;
//   * stopping cancels what has not happened and returns those credits, and nothing else;
//   * the client can see their own series, and another client cannot.
//
// Everything lives in 2090, which nothing else touches. The client is one the suite makes
// (series-client-<stamp>, signed in as itself), never the seed client: until 2026-10-27 this ran
// on client@untapped.dev and, though it put the balance back, left 34 ledger rows on them every
// run. Its people are swept by prefix at the start and in a `finally`, and the last assertion
// compares every ledger, balance, booking and membership with how the run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { weeklyDates } from '../src/lib/weekly-series'
import { studioDateOf } from '../src/lib/studio-time'

config({ path: '.env.local' })

const BASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const admin = createClient(BASE, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const mk = () => createClient(BASE, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const TZ = 'America/New_York'
const YEAR = 2090
const nyClock = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (day: string, n: number) => ymd(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000))

// The US clocks go back on the first Sunday of November. Start on the Tuesday twelve days
// before it, so weeks 0 and 1 are on daylight time and weeks 2 and 3 are not.
function firstSundayOfNovember(year: number): string {
  const d = new Date(Date.UTC(year, 10, 1))
  while (d.getUTCDay() !== 0) d.setUTCDate(d.getUTCDate() + 1)
  return ymd(d)
}
const FIRST = addDays(firstSundayOfNovember(YEAR), -12)

type SeriesResult = { series_id: string; booked: string[]; skipped: { at: string; why: string }[]; stopped_by: string }

async function run() {
  const trainer = mk()
  const client = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t!.id as string
  const id = async (email: string) => (await admin.from('profiles').select('id').eq('email', email).single()).data!.id as string
  const trainerId = await id('trainer@untapped.dev')
  const stamp = Date.now()

  // Everyone this suite makes is series-…@untapped.dev, so a run that died half-way is swept by the
  // next run's start as well as by its own finally. Logins first, then what hangs off a profile.
  const clearPeople = async () => {
    const { data: mine } = await admin.from('profiles').select('id, auth_user_id').like('email', 'series-%@untapped.dev')
    for (const p of mine ?? []) {
      if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id as string)
      await admin.from('credit_ledger').delete().eq('client_id', p.id)
      await admin.from('credit_balances').delete().eq('client_id', p.id)
      await admin.from('tenant_members').delete().eq('user_id', p.id)
      await admin.from('profiles').delete().eq('id', p.id)
    }
  }
  // What "as it found them" means: how long every ledger is, every balance, every booking and
  // series, and who belongs to what.
  const dbState = async () => {
    const count = async (table: string) => (await admin.from(table).select('*', { count: 'exact', head: true })).count
    const { data: bal } = await admin.from('credit_balances').select('tenant_id, client_id, balance, expires_at').order('client_id')
    return JSON.stringify({
      ledger: await count('credit_ledger'),
      bookings: await count('bookings'),
      series: await count('booking_series'),
      members: await count('tenant_members'),
      profiles: await count('profiles'),
      bal,
    })
  }
  await cleanup(tenantId)
  await clearPeople()
  const found = await dbState()

  // ---- the suite's own client ------------------------------------------------------------------
  const clientEmail = `series-client-${stamp}@untapped.dev`
  const { data: made, error: madeErr } = await admin.auth.admin.createUser({
    email: clientEmail,
    password: 'devpassword123',
    email_confirm: true,
    user_metadata: { full_name: 'Series Client' },
  })
  if (madeErr) throw new Error(`could not create the suite's client: ${madeErr.message}`)
  const clientId = made.user.id
  await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: clientId, role: 'client', status: 'active' })
  const { data: signedIn } = await client.auth.signInWithPassword({ email: clientEmail, password: 'devpassword123' })
  ok('fixture: the suite signs in as a client of its own', signedIn?.user?.id === clientId)

  const balanceOf = async (who: string) =>
    ((await admin.from('credit_balances').select('balance').eq('tenant_id', tenantId).eq('client_id', who).maybeSingle()).data
      ?.balance as number | undefined) ?? 0
  // adjust_credits is staff-gated by auth.uid(), so it runs as the TRAINER — the service role
  // has no auth.uid() and would be refused.
  const setCredits = async (who: string, n: number) => {
    const delta = n - (await balanceOf(who))
    if (delta === 0) return
    const { error } = await trainer.rpc('adjust_credits', { _tenant: tenantId, _client: who, _amount: delta })
    if (error) throw new Error(`could not set credits: ${error.message}`)
  }
  let otherId: string | null = null
  let outsiderId: string | null = null

  const series = (db: ReturnType<typeof mk>, args: Record<string, unknown>) =>
    db
      .rpc('create_booking_series', {
        _tenant: tenantId,
        _client: clientId,
        _location: null,
        _trainer: trainerId,
        _first_on: FIRST,
        _starts_time: '18:00',
        _minutes: 60,
        _time_zone: TZ,
        _ends: 'count',
        _count: 4,
        _until_on: null,
        _note: null,
        ...args,
      })
      .single()
  const rowsOf = async (seriesId: string) =>
    ((await admin.from('bookings').select('id, starts_at, status, trainer_id, series_id').eq('series_id', seriesId).order('starts_at'))
      .data ?? []) as { id: string; starts_at: string; status: string; trainer_id: string | null; series_id: string }[]
  const seriesCount = async () =>
    (await admin.from('booking_series').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).gte('first_on', `${YEAR}-01-01`)).count ?? 0

  try {
    await cleanup(tenantId)

    // ---- the gate ------------------------------------------------------------------------
    await setCredits(clientId, 10)
    const asClient = await series(client, {})
    ok('a client cannot book a weekly series', /not allowed/i.test(asClient.error?.message ?? ''))
    ok('and the refused call booked nothing', (await balanceOf(clientId)) === 10 && (await seriesCount()) === 0)

    // ---- four weeks, across the clock change ------------------------------------------------
    const four = await series(trainer, {})
    const r4 = four.data as SeriesResult | null
    ok('the trainer books four weekly sessions', !four.error && r4?.booked.length === 4 && r4.skipped.length === 0 && r4.stopped_by === 'count')
    const rows4 = r4 ? await rowsOf(r4.series_id) : []
    ok('each is an ordinary confirmed booking in the series, his', rows4.length === 4 && rows4.every((b) => b.status === 'confirmed' && b.trainer_id === trainerId))
    ok('every week at 6:00 PM in the studio', rows4.every((b) => nyClock(b.starts_at) === '18:00'))
    ok(
      'across the clock change — the instant moves, the wall clock does not',
      rows4.length === 4 && rows4[0].starts_at.slice(11, 16) === '22:00' && rows4[3].starts_at.slice(11, 16) === '23:00',
    )
    ok('each week took a credit', (await balanceOf(clientId)) === 6)
    const { count: deducts } = await admin
      .from('credit_ledger')
      .select('id', { count: 'exact', head: true })
      .in('booking_id', rows4.map((b) => b.id))
      .eq('type', 'booking_deduct')
      .eq('note', 'Weekly session booked by trainer')
    ok('and the ledger says so, once per week', deducts === 4)
    const preview = weeklyDates({ firstOn: FIRST, ends: 'count', count: 4, credits: 10 })
    ok(
      "the form's preview names the same four weeks",
      JSON.stringify(preview.dates) === JSON.stringify(rows4.map((b) => studioDateOf(b.starts_at))) && preview.stoppedBy === 'count',
    )

    // ---- the client can see their own series; nobody else's client can ------------------------
    const seen = await client.from('booking_series').select('id').eq('id', r4!.series_id)
    ok('the client can see their own series', (seen.data ?? []).length === 1)

    // ---- stop: what has not happened is cancelled and its credits come back ---------------------
    await admin.from('bookings').update({ status: 'completed' }).eq('id', rows4[0].id)
    const notMine = await client.rpc('stop_booking_series', { _series: r4!.series_id })
    ok('a client cannot stop a series', /not allowed/i.test(notMine.error?.message ?? ''))
    const before = await balanceOf(clientId)
    const stopped = await trainer.rpc('stop_booking_series', { _series: r4!.series_id })
    ok('the trainer stops it, and is told how many sessions came off', !stopped.error && stopped.data === 3)
    const after = await rowsOf(r4!.series_id)
    ok('those three are cancelled', after.filter((b) => b.status === 'cancelled').length === 3)
    ok('and the one that already happened is left as it was', after[0].status === 'completed')
    ok('their three credits came back', (await balanceOf(clientId)) === before + 3)
    const again = await trainer.rpc('stop_booking_series', { _series: r4!.series_id })
    ok('stopping twice is refused', /already stopped/i.test(again.error?.message ?? ''))

    // ---- clashes are skipped, never double-booked ----------------------------------------------
    // Week 1 the client already has a session; week 2 the trainer is with someone else; week 3
    // he has blocked the evening off. Asking for three sessions still gets three.
    const second = addDays(FIRST, 14)
    const { data: other } = await admin
      .from('profiles')
      .insert({ email: `series-other-${stamp}@untapped.dev`, full_name: 'Series Other' })
      .select('id')
      .single()
    otherId = other!.id as string
    await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: otherId, role: 'client', status: 'active' })
    await setCredits(otherId, 1)
    await setCredits(clientId, 10)
    const at = (day: string, hh = 22) => `${day}T${String(hh).padStart(2, '0')}:00:00Z`
    await trainer.rpc('create_booking', {
      _tenant: tenantId, _client: clientId, _location: null, _trainer: null,
      _starts_at: at(addDays(FIRST, 7)), _ends_at: at(addDays(FIRST, 7), 23), _note: null,
    })
    // Week 2 is after the clocks go back, so 6 PM is 23:00 UTC.
    await trainer.rpc('create_booking', {
      _tenant: tenantId, _client: otherId, _location: null, _trainer: trainerId,
      _starts_at: at(second, 23), _ends_at: `${addDays(second, 1)}T00:00:00Z`, _note: null,
    })
    await admin.from('availability_blocks').insert({
      tenant_id: tenantId, starts_at: at(addDays(FIRST, 21), 23), ends_at: `${addDays(FIRST, 22)}T01:00:00Z`, reason: `series test ${stamp}`,
    })
    const three = await series(trainer, { _count: 3 })
    const r3 = three.data as SeriesResult | null
    const why = (r3?.skipped ?? []).map((s) => s.why)
    ok('a week the client is already booked is skipped', why.includes('client'))
    ok('so is a week the trainer is with someone else', why.includes('trainer'))
    ok('and a week he has blocked off', why.includes('time_off'))
    ok('three sessions were still booked, by carrying on past the clashes', r3?.booked.length === 3)
    const rows3 = r3 ? await rowsOf(r3.series_id) : []
    ok(
      'on weeks 0, 4 and 5',
      JSON.stringify(rows3.map((b) => studioDateOf(b.starts_at))) === JSON.stringify([FIRST, addDays(FIRST, 28), addDays(FIRST, 35)]),
    )
    ok('and only the booked weeks were charged', (await balanceOf(clientId)) === 10 - 1 - 3)
    await trainer.rpc('stop_booking_series', { _series: r3!.series_id })

    // ---- the credits are an end for every kind ----------------------------------------------
    await cleanup(tenantId)
    await setCredits(clientId, 2)
    const byCredits = await series(trainer, { _ends: 'credits', _count: null })
    ok(
      '"until their credits run out" books exactly what the balance pays for',
      (byCredits.data as SeriesResult | null)?.booked.length === 2 && (byCredits.data as SeriesResult).stopped_by === 'credits',
    )
    ok('and leaves them on nothing', (await balanceOf(clientId)) === 0)

    await cleanup(tenantId)
    await setCredits(clientId, 2)
    const short = await series(trainer, { _count: 5 })
    ok(
      'asking for five with two credits books two, and says why it stopped',
      (short.data as SeriesResult | null)?.booked.length === 2 && (short.data as SeriesResult).stopped_by === 'credits',
    )

    await cleanup(tenantId)
    await setCredits(clientId, 10)
    const byDate = await series(trainer, { _ends: 'date', _count: null, _until_on: addDays(FIRST, 21) })
    ok('"until a date" includes that date', (byDate.data as SeriesResult | null)?.booked.length === 4 && (byDate.data as SeriesResult).stopped_by === 'date')
    ok(
      'and the preview agrees',
      weeklyDates({ firstOn: FIRST, ends: 'date', untilOn: addDays(FIRST, 21), credits: 10 }).dates.length === 4,
    )

    // ---- what is refused, and leaves nothing behind -------------------------------------------
    await cleanup(tenantId)
    await setCredits(clientId, 0)
    const broke = await series(trainer, { _ends: 'credits', _count: null })
    ok('no credits is refused as no credits', /insufficient credits/i.test(broke.error?.message ?? ''))
    ok('and no empty series is left behind', (await seriesCount()) === 0)

    await setCredits(clientId, 5)
    const past = await series(trainer, { _first_on: '2020-01-07' })
    ok('a series cannot start in the past', /in the future/i.test(past.error?.message ?? ''))

    const { data: outsider } = await admin
      .from('profiles')
      .insert({ email: `series-outsider-${stamp}@untapped.dev`, full_name: 'Series Outsider' })
      .select('id')
      .single()
    outsiderId = outsider!.id as string
    const stranger = await series(trainer, { _client: outsiderId })
    ok('nor for someone who is not on the roster', /not a member/i.test(stranger.error?.message ?? ''))

    // ---- one week cancelled is just that week -------------------------------------------------
    const weekly = await series(trainer, { _count: 3 })
    const rw = weekly.data as SeriesResult | null
    const wrows = rw ? await rowsOf(rw.series_id) : []
    const cancelOne = await client.rpc('cancel_booking', { _booking: wrows[1]?.id, _reason: 'away' })
    const wafter = rw ? await rowsOf(rw.series_id) : []
    ok(
      'a client cancelling one week cancels that week and no other',
      !cancelOne.error && wafter.filter((b) => b.status === 'cancelled').length === 1 && wafter[1].status === 'cancelled',
    )
    const { data: still } = await admin.from('booking_series').select('stopped_at').eq('id', rw!.series_id).single()
    ok('and the series carries on', still?.stopped_at === null)

    // ---- another client cannot see it -------------------------------------------------------
    // (The 'other' client has no login of its own here, so this asks as the signed-in client
    // whether they can see a series that is not theirs: book one for `other`, then look.)
    await setCredits(otherId, 2)
    const theirs = await series(trainer, { _client: otherId, _count: 1, _first_on: addDays(FIRST, 63) })
    const peek = await client.from('booking_series').select('id').eq('id', (theirs.data as SeriesResult | null)?.series_id ?? '')
    ok("a client cannot see another client's series", !theirs.error && (peek.data ?? []).length === 0)
  } finally {
    await cleanup(tenantId)
    await clearPeople()
  }
  ok('everyone else is as the suite found them: ledgers, balances, bookings, series, memberships', (await dbState()) === found)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

/** Everything in the 2090 window: bookings, series and the time-off blocks this suite adds. */
async function cleanup(tenantId: string) {
  await admin.from('bookings').delete().eq('tenant_id', tenantId).gte('starts_at', `${YEAR}-01-01`).lt('starts_at', `${YEAR + 1}-01-01`)
  await admin.from('booking_series').delete().eq('tenant_id', tenantId).gte('first_on', `${YEAR}-01-01`)
  await admin.from('availability_blocks').delete().eq('tenant_id', tenantId).like('reason', 'series test %')
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
