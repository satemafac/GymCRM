// Nutrition, tracking only (O7): the arithmetic (lib/nutrition.ts) and the boundaries
// (20261016000001), the second as the real roles — the trainer and the client, signed in.
//
// What must hold:
//   * a suggestion from the intake is maintenance by Mifflin–St Jeor, and says what it assumed;
//   * a target's calories are its macros' by 4/4/9, in the database and on screen alike;
//   * only staff set targets; the client reads theirs and cannot change them;
//   * only the client writes their log — not their trainer, not another client — and an
//     in-person client cannot while nutrition follows the workouts rule;
//   * a log or a target can only belong to someone on the workspace's roster;
//   * nobody else's client can read it, and the trainer reads but cannot delete it.
//
// The test client's targets and client type are put back as they were found, in a `finally`.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { amountLabel, BULK_SURPLUS, caloriesOf, CUT_DEFICIT, CUT_PROTEIN_G_PER_KG, forGrams, remaining, suggestTargets, sumEntries, weekSummary, yearsBetween } from '../src/lib/nutrition'
import { fillWeek, LAPSED_DAYS, logStatus, sortRoster, statusText } from '../src/lib/nutrition-roster'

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

// ---- the arithmetic -------------------------------------------------------------------------
const today = '2026-10-17'
const her = { weightKg: 68, heightCm: 170, birthDate: '1990-03-02', gender: 'Female', trainingFrequency: '3-4x / week' }
const s = suggestTargets(her, today)
ok(
  'a suggestion is maintenance by Mifflin–St Jeor: 10·68 + 6.25·170 − 5·36 − 161, × 1.55',
  'maintenance' in s && s.maintenance === 2172,
)
ok('protein 2 g a kilo, fat a quarter of the calories, the rest carbs — to 5 g', 'protein' in s && s.protein === 135 && s.fat === 60 && s.carbs === 275)
ok('and its calories are its macros’ by 4/4/9', 'calories' in s && s.calories === caloriesOf(s) && s.calories === 2180)
ok('with nothing assumed, it says nothing about assumptions', 'notes' in s && s.notes.length === 0)
// Weight loss and bulk beside maintenance (O25, his call of 2026-11-07).
const opts = 'options' in s ? s.options : []
const opt = (k: string) => opts.find((o) => o.kind === k)
ok('three suggestions, in the order he reads them: weight loss, maintenance, bulk', opts.map((o) => o.kind).join() === 'cut,maintain,bulk')
ok('maintenance is the suggestion it always was', JSON.stringify(opt('maintain')) === JSON.stringify({ kind: 'maintain', label: 'Maintenance', protein: 135, carbs: 275, fat: 60, calories: 2180 }))
ok(
  `weight loss: ${CUT_DEFICIT * 100}% under maintenance (1,738), protein up to ${CUT_PROTEIN_G_PER_KG} g/kg — 150 / 170 / 50`,
  opt('cut')?.protein === 150 && opt('cut')?.carbs === 170 && opt('cut')?.fat === 50 && opt('cut')?.calories === 1730,
)
ok(`bulk: ${BULK_SURPLUS * 100}% over (2,389), protein as at maintenance — 135 / 315 / 65`, opt('bulk')?.protein === 135 && opt('bulk')?.carbs === 315 && opt('bulk')?.fat === 65 && opt('bulk')?.calories === 2385)
ok('every suggestion’s calories are its grams’ by 4/4/9', opts.length === 3 && opts.every((o) => o.calories === caloriesOf(o)))
const them = suggestTargets({ ...her, gender: 'Non-binary', trainingFrequency: null }, today)
ok(
  'anyone not male or female gets the midpoint of the two, and it says so — as it does for missing training',
  'notes' in them && them.notes.some((n) => /midpoint/.test(n)) && them.notes.some((n) => /light activity/.test(n)),
)
const none = suggestTargets({ ...her, heightCm: null, birthDate: null }, today)
ok('with no height or date of birth there is no suggestion, and it names what is missing', 'missing' in none && none.missing.join() === 'height,date of birth')
ok('age turns over on the birthday, not before', yearsBetween('1990-10-17', '2026-10-16') === 35 && yearsBetween('1990-10-17', '2026-10-17') === 36)
const day = sumEntries([
  { calories: 150, protein: 15.2, carbs: 8.1, fat: 4 },
  { calories: 420, protein: 30.1, carbs: 40, fat: 12.3 },
])
ok('a day adds up, macros to one decimal', day.calories === 570 && day.protein === 45.3 && day.carbs === 48.1 && day.fat === 16.3)
ok('over a target is a negative "left"', remaining({ calories: 500, protein: 40, carbs: 50, fat: 10 }, day).calories === -70)
const target = { calories: 2000, protein: 150, carbs: 200, fat: 67 }
const week = [
  { day: 'a', totals: { calories: 2050, protein: 150, carbs: 0, fat: 0 }, entries: 3 },
  { day: 'b', totals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, entries: 0 },
  { day: 'c', totals: { calories: 1500, protein: 120, carbs: 0, fat: 0 }, entries: 2 },
]
const w = weekSummary(week, target)
ok('a week averages the days logged, not the empty ones as zeros', w.daysLogged === 2 && w.avgCalories === 1775)
ok('and counts the days within 10% of calories and at 90% of protein', w.onCalories === 1 && w.onProtein === 1)

// ---- logging from the catalogue (step 2) -----------------------------------------------------
const banana = { calories: 89, protein: 1.09, carbs: 22.84, fat: 0.33 }
const medium = forGrams(banana, 118)
ok('a portion is worked out from the per-100 g numbers', medium.calories === 105 && medium.protein === 1.3 && medium.carbs === 27 && medium.fat === 0.4)
ok('one portion reads as itself, more as "n ×", grams as grams', amountLabel(1, { label: '1 medium' }, 118) === '1 medium' && amountLabel(1.5, { label: '1 cup' }, 360) === '1.5 × 1 cup' && amountLabel(1, null, 150) === '150 g')

// ---- the trainer's roster (O18) --------------------------------------------------------------
const rToday = '2026-11-07'
const st = (last: string | null) => statusText(logStatus(last, rToday))
ok('logged today reads as logged today', logStatus(rToday, rToday).kind === 'logging' && st(rToday) === 'Logged today')
ok('two days without is still logging — the day is not over', logStatus('2026-11-05', rToday).kind === 'logging' && st('2026-11-05') === 'Last logged 2 days ago')
ok(`${LAPSED_DAYS} days without is slipping, and says how long`, logStatus('2026-11-04', rToday).kind === 'lapsed' && st('2026-11-04') === 'Not logged in 3 days')
ok('never is never', st(null) === 'Never logged')
const filled = fillWeek(
  [
    { day: '2026-11-07', calories: 570, protein: 45.25, carbs: 48.1, fat: 16.3, entries: 2 },
    { day: '2026-11-03', calories: 300, protein: 20, carbs: 10, fat: 5, entries: 1 },
    { day: '2026-10-30', calories: 999, protein: 99, carbs: 99, fat: 99, entries: 9 },
  ],
  rToday,
)
ok(
  'a roster week is the seven days ending today, oldest first, gaps filled, nothing older',
  filled.length === 7 && filled[0].day === '2026-11-01' && filled[6].day === rToday && filled.filter((d) => d.entries > 0).length === 2,
)
ok('its days carry their totals, macros to one decimal', filled[6].totals.calories === 570 && filled[6].totals.protein === 45.3 && filled[6].entries === 2)
// Built so every wrong rule gives a different order: by name, shortest gap first, never before
// slipping, or most days logged first.
const loggedDays = (n: number) => fillWeek(Array.from({ length: n }, (_, i) => ({ day: `2026-11-0${7 - i}`, calories: 100, protein: 10, carbs: 10, fat: 1, entries: 1 })), rToday)
const person = (name: string, last: string | null, days: number) => ({ clientId: name, name, goal: null, lastLoggedOn: last, week: loggedDays(days) })
const order = sortRoster(
  [
    person('Ana', '2026-11-03', 0),
    person('Ben', '2026-10-29', 0),
    person('Cal', null, 0),
    person('Dee', rToday, 6),
    person('Eve', '2026-11-06', 2),
    person('Fay', rToday, 2),
  ],
  rToday,
).map((p) => p.name)
ok(
  'whoever needs a nudge first: stopped longest, stopped, never started, then fewest days logged (names break ties)',
  order.join() === 'Ben,Ana,Cal,Eve,Fay,Dee',
)

// ---- the boundaries, as the real roles ------------------------------------------------------
async function run() {
  const trainer = mk()
  const client = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t!.id as string
  const { data: cp } = await admin.from('profiles').select('id, client_type').eq('email', 'client@untapped.dev').single()
  const clientId = cp!.id as string
  const typeBefore = cp!.client_type as string | null
  const { data: goalBefore } = await admin.from('nutrition_goals').select('protein_g, carbs_g, fat_g').eq('tenant_id', tenantId).eq('client_id', clientId).maybeSingle()
  const stamp = Date.now()
  const tag = `NT ${stamp}`
  let otherId: string | null = null
  let outsiderId: string | null = null
  let quietId: string | null = null
  let rivalId: string | null = null

  const entry = (who: string, extra: Record<string, unknown> = {}) => ({
    tenant_id: tenantId,
    client_id: who,
    eaten_on: today,
    name: `${tag} yogurt`,
    amount: '1 cup',
    calories: 150,
    protein_g: 15,
    carbs_g: 8,
    fat_g: 4,
    ...extra,
  })

  try {
    // ---- targets ------------------------------------------------------------------------
    const set = await trainer
      .from('nutrition_goals')
      .upsert({ tenant_id: tenantId, client_id: clientId, protein_g: 150, carbs_g: 200, fat_g: 70 }, { onConflict: 'tenant_id,client_id' })
      .select('calories')
      .single()
    ok('the trainer sets a client’s targets', !set.error)
    ok('and the database works out the calories by 4/4/9', set.data?.calories === 4 * 150 + 4 * 200 + 9 * 70)
    const mine = await client.from('nutrition_goals').select('protein_g').eq('client_id', clientId)
    ok('the client can read their own targets', mine.data?.[0]?.protein_g === 150)
    const change = await client
      .from('nutrition_goals')
      .update({ protein_g: 300 })
      .eq('tenant_id', tenantId)
      .eq('client_id', clientId)
      .select('protein_g')
    ok('but cannot change them', (change.data ?? []).length === 0)
    const { data: still } = await admin.from('nutrition_goals').select('protein_g').eq('tenant_id', tenantId).eq('client_id', clientId).single()
    ok('so they are as the trainer left them', still?.protein_g === 150)

    // ---- the log is the client's own -------------------------------------------------------
    const logged = await client.from('food_logs').insert(entry(clientId)).select('id').single()
    ok('the client logs what they ate', !logged.error && !!logged.data?.id)
    const read = await client.from('food_logs').select('id').eq('id', logged.data?.id ?? '')
    ok('and reads it back', (read.data ?? []).length === 1)
    const seen = await trainer.from('food_logs').select('id').eq('id', logged.data?.id ?? '')
    ok('the trainer reads it too', (seen.data ?? []).length === 1)
    const forThem = await trainer.from('food_logs').insert(entry(clientId))
    ok('but cannot write in it', !!forThem.error)
    const byTrainer = await trainer.from('food_logs').delete().eq('id', logged.data?.id ?? '').select('id')
    ok('or delete from it', (byTrainer.data ?? []).length === 0)

    // Another client of the same workspace, with no login of their own.
    const { data: other } = await admin.from('profiles').insert({ email: `nt-other-${stamp}@untapped.dev`, full_name: 'NT Other' }).select('id').single()
    otherId = other!.id as string
    await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: otherId, role: 'client', status: 'active' })
    const asOther = await client.from('food_logs').insert(entry(otherId))
    ok('a client cannot log for someone else', !!asOther.error)
    const { data: theirs } = await admin.from('food_logs').insert(entry(otherId)).select('id').single()
    const peek = await client.from('food_logs').select('id').eq('id', theirs!.id as string)
    ok("nor read another client's log", (peek.data ?? []).length === 0)
    const peekGoal = await client.from('nutrition_goals').select('client_id').eq('client_id', otherId)
    ok("or their targets", (peekGoal.data ?? []).length === 0)

    // ---- the in-person rule ------------------------------------------------------------------
    await admin.from('profiles').update({ client_type: 'in_person' }).eq('id', clientId)
    const inPerson = await client.from('food_logs').insert(entry(clientId))
    ok('an in-person client cannot log, while nutrition follows the workouts rule', !!inPerson.error)
    await admin.from('profiles').update({ client_type: typeBefore }).eq('id', clientId)

    // ---- only someone on the roster ----------------------------------------------------------
    const { data: outsider } = await admin.from('profiles').insert({ email: `nt-outsider-${stamp}@untapped.dev`, full_name: 'NT Outsider' }).select('id').single()
    outsiderId = outsider!.id as string
    const stray = await admin.from('food_logs').insert(entry(outsiderId))
    ok('a log cannot be filed under someone off the roster, even by the service role', /not on this roster/i.test(stray.error?.message ?? ''))
    const strayGoal = await trainer.from('nutrition_goals').insert({ tenant_id: tenantId, client_id: outsiderId, protein_g: 100, carbs_g: 100, fat_g: 50 })
    ok('nor can targets', /not on this roster/i.test(strayGoal.error?.message ?? ''))

    // ---- the food catalogue (step 2) -----------------------------------------------------------
    const { count: foods } = await admin.from('foods').select('id', { count: 'exact', head: true }).eq('source', 'usda')
    ok('the USDA everyday foods are loaded', (foods ?? 0) > 13000)
    const first = async (q: string) => ((await client.rpc('search_foods', { _q: q, _limit: 3 })).data ?? [])[0]?.name as string | undefined
    ok('searching finds the food itself first — "banana" is "Banana, raw"', (await first('banana')) === 'Banana, raw')
    ok('the way survey foods name fish still ranks first — "salmon" is "Fish, salmon…"', /^Fish, salmon/.test((await first('salmon')) ?? ''))
    ok('plurals are let go — "eggs" finds an egg, not eggnog', /^Egg,/.test((await first('eggs')) ?? ''))
    ok('a word typed second still decides — "white rice" is rice', /^Rice, white/.test((await first('white rice')) ?? ''))
    // 20261025000003: a word that ends a word in a name before one that starts a word, and that
    // before one buried inside a word. "cola" brought up "Pina Colada", then "Chocolate dip".
    const top = async (q: string, n: number) =>
      (((await client.rpc('search_foods', { _q: q, _limit: n })).data ?? []) as { name: string }[]).map((f) => f.name)
    const colas = await top('cola', 5)
    ok('"cola" is cola — every one of the first five has it as a word', colas.length === 5 && colas.every((n) => /(^|[^a-z])cola([^a-z]|$)/i.test(n)))
    const berries = await top('berries', 5)
    ok(
      'and a compound counts as ending in it — "berries" still brings up blueberries, not babyfood first',
      berries.some((n) => /^Blueberries, raw/.test(n)) && !berries.some((n) => /babyfood|cereal/i.test(n)),
    )
    ok('a word inside another is still found, last — "burger" finds the cheeseburger', (await top('burger', 50)).some((n) => /cheeseburger/i.test(n)))
    const stranger = await mk().rpc('search_foods', { _q: 'banana', _limit: 3 })
    ok('nobody signed out can search', !!stranger.error)
    const scribble = await client.from('foods').insert({ id: `usda:test:${stamp}`, source: 'usda', name: `${tag} fake`, calories: 1 })
    ok('nor can a client add to the catalogue', !!scribble.error)
    const { data: pick } = await client.rpc('search_foods', { _q: 'banana', _limit: 1 })
    const fromCatalogue = await client
      .from('food_logs')
      .insert(entry(clientId, { name: `${tag} banana`, source: 'usda', food_id: (pick ?? [])[0]?.id }))
      .select('food_id, source')
      .single()
    ok('a food logged from search keeps which food it was', !fromCatalogue.error && fromCatalogue.data?.source === 'usda' && !!fromCatalogue.data?.food_id)

    // ---- the trainer's roster (O18, 20261107000001) ---------------------------------------------
    // Added up in SQL: a week of rows for the whole workspace would pass PostgREST's 1000-row cap.
    const back = (n: number) => fillWeek([], today)[6 - n]?.day ?? ''
    const tenAgo = '2026-10-07'
    // Yesterday holds only these two; today already has the entry logged for them above.
    for (const [eaten_on, calories, protein_g] of [
      [back(1), 150, 15],
      [back(1), 420, 30.5],
      [back(3), 300, 20],
      [tenAgo, 999, 99],
    ] as const) {
      await admin.from('food_logs').insert(entry(otherId!, { eaten_on, calories, protein_g }))
    }
    const { data: quiet } = await admin.from('profiles').insert({ email: `nt-quiet-${stamp}@untapped.dev`, full_name: 'NT Quiet' }).select('id').single()
    quietId = quiet!.id as string
    await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: quietId, role: 'client', status: 'active' })
    await admin.from('food_logs').insert(entry(quietId, { eaten_on: tenAgo }))

    type RosterRpcRow = { client_id: string; last_logged_on: string; days: { day: string; calories: number; protein: number; entries: number }[] }
    const roster = await trainer.rpc('nutrition_roster', { _tenant: tenantId, _today: today })
    const rows = (roster.data ?? []) as RosterRpcRow[]
    const them = rows.find((r) => r.client_id === otherId)
    ok('the trainer gets one row per client who has logged', !roster.error && !!them && rows.filter((r) => r.client_id === otherId).length === 1)
    ok('with their last day', them?.last_logged_on === today)
    ok('and only the last seven days, oldest first', them?.days.map((d) => d.day).join() === `${back(3)},${back(1)},${today}`)
    const theirYesterday = them?.days.find((d) => d.day === back(1))
    ok(
      'two things eaten in a day are one day of 570 calories and 45.5 g protein',
      Number(theirYesterday?.calories) === 570 && Number(theirYesterday?.protein) === 45.5 && theirYesterday?.entries === 2,
    )
    const q = rows.find((r) => r.client_id === quietId)
    ok('a client who stopped still has their last day, from before the week', q?.last_logged_on === tenAgo && q.days.length === 0)
    const own = await client.rpc('nutrition_roster', { _tenant: tenantId, _today: today })
    ok('a client gets nothing back — not even their own row (they have logged today)', !own.error && (own.data ?? []).length === 0)
    const nobody = await mk().rpc('nutrition_roster', { _tenant: tenantId, _today: today })
    ok('nobody signed out can call it', !!nobody.error)
    const { data: rival } = await admin.from('tenants').insert({ name: `NT Rival ${stamp}`, slug: `nt-rival-${stamp}` }).select('id').single()
    rivalId = rival!.id as string
    await admin.from('tenant_members').insert({ tenant_id: rivalId, user_id: otherId, role: 'client', status: 'active' })
    await admin.from('food_logs').insert(entry(otherId!, { tenant_id: rivalId }))
    const across = await trainer.rpc('nutrition_roster', { _tenant: rivalId, _today: today })
    ok('and a trainer reads no workspace but their own', !across.error && (across.data ?? []).length === 0)

    // ---- removing ----------------------------------------------------------------------------
    const gone = await client.from('food_logs').delete().eq('id', logged.data?.id ?? '').select('id')
    ok('the client removes their own entry', (gone.data ?? []).length === 1)
  } finally {
    await admin.from('food_logs').delete().like('name', `${tag}%`)
    await admin.from('foods').delete().like('id', 'usda:test:%')
    await admin.from('profiles').update({ client_type: typeBefore }).eq('id', clientId)
    if (goalBefore) {
      await admin
        .from('nutrition_goals')
        .upsert({ tenant_id: tenantId, client_id: clientId, ...goalBefore }, { onConflict: 'tenant_id,client_id' })
    } else {
      await admin.from('nutrition_goals').delete().eq('tenant_id', tenantId).eq('client_id', clientId)
    }
    // The rival workspace by its stamp, not its id — a run that crashed before keeping the id
    // still left one behind.
    const { data: rivals } = await admin.from('tenants').select('id').like('slug', 'nt-rival-%')
    for (const r of [...(rivals ?? []), ...(rivalId ? [{ id: rivalId }] : [])]) {
      await admin.from('food_logs').delete().eq('tenant_id', r.id)
      await admin.from('tenant_members').delete().eq('tenant_id', r.id)
      await admin.from('tenants').delete().eq('id', r.id)
    }
    const ids = [otherId, outsiderId, quietId].filter(Boolean) as string[]
    const { data: strays } = await admin.from('profiles').select('id').like('email', 'nt-%@untapped.dev')
    for (const id of [...ids, ...(strays ?? []).map((r) => r.id as string)]) {
      await admin.from('food_logs').delete().eq('client_id', id)
      await admin.from('nutrition_goals').delete().eq('client_id', id)
      await admin.from('tenant_members').delete().eq('user_id', id)
      await admin.from('profiles').delete().eq('id', id)
    }
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
