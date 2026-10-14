// Selling a calendar program (O8) — the paid path, through the real provisioning function the
// Stripe webhook calls (lib/program-fulfill.ts), against the local database.
//
// What must hold:
//   * the storefront says what a calendar program is (its weeks, its workouts, its checklist)
//     to someone with no session at all, and still only for a published program;
//   * a purchase puts the buyer on the program from the studio's today, every workout dated and
//     marked as bought — so an in-person buyer still sees what they paid for;
//   * a replayed webhook changes nothing, a program with nothing in it is never "delivered",
//     and the programs sold before calendar programs still deliver as they did;
//   * and before any of that, nothing is for sale that would deliver nothing: a calendar
//     program emptied while on sale cannot be bought (program_buyable, the buy action's check).
//
// Run with `--conditions=react-server`: program-fulfill imports 'server-only', which only
// resolves to a no-op under that condition. The Resend key is cleared before the email module
// loads, so this never sends a real email.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'

config({ path: '.env.local' })
process.env.RESEND_API_KEY = ''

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

async function run() {
  const { provisionProgramPurchase } = await import('../src/lib/program-fulfill')
  const { tenantToday } = await import('../src/lib/check-in-data')
  const { programDate } = await import('../src/lib/program-calendar')

  const stamp = Date.now()
  const { data: t } = await admin.from('tenants').select('id, slug').eq('slug', 'untapped-potential').single()
  const tenantId = t!.id as string
  const today = await tenantToday(admin as never, tenantId)
  const made = { programs: [] as string[], users: [] as string[], templates: [] as string[], exercises: [] as string[] }

  // Restored in `finally` — a run that dies half-way must not leave the test client in-person.
  const clientTypeBefore = (await admin.from('profiles').select('id, client_type').eq('email', 'client@untapped.dev').single()).data
  try {
    // ---- a calendar program on sale: two workouts, days 1 and 3 ------------------------------
    const { data: ex } = await admin
      .from('exercises')
      .insert({ tenant_id: tenantId, name: `Sale Squat ${stamp}`, category: 'Lower Body' })
      .select('id')
      .single()
    made.exercises.push(ex!.id)
    const { data: lib } = await admin
      .from('workout_templates')
      .insert({ tenant_id: tenantId, name: `Sale Legs ${stamp}` })
      .select('id')
      .single()
    made.templates.push(lib!.id)
    await admin
      .from('workout_template_items')
      .insert({ tenant_id: tenantId, template_id: lib!.id, exercise_id: ex!.id, position: 0, sets: 3, reps: '10' })

    const { data: prog } = await admin
      .from('programs')
      .insert({
        tenant_id: tenantId,
        title: `6-Week Challenge ${stamp}`,
        kind: 'calendar',
        weeks: 1,
        slug: `challenge-${stamp}`,
        price_cents: 2900,
        benefits: ['3 workouts a week', 'Form checks from me'],
      })
      .select('id')
      .single()
    made.programs.push(prog!.id)
    await admin.rpc('program_add_workout', { _program: prog!.id, _week: 1, _day: 1, _source: lib!.id })
    await admin.rpc('program_add_workout', { _program: prog!.id, _week: 1, _day: 3, _source: lib!.id })

    // ---- the storefront, for a stranger -------------------------------------------------------
    const anon = mk()
    const before = await anon.rpc('public_program', { _tenant_slug: t!.slug, _program_slug: `challenge-${stamp}` })
    ok('an unpublished program is not on the storefront', (before.data ?? []).length === 0)
    // program_buyable is the buy action's last check before Stripe (actions/buy-program.ts),
    // asked here as the stranger the action runs as.
    const { data: draftBuyable } = await anon.rpc('program_buyable', { _program: prog!.id })
    ok('nor can it be bought', draftBuyable === false)
    await admin.from('programs').update({ is_published: true }).eq('id', prog!.id)
    const { data: shop } = await anon.rpc('public_program', { _tenant_slug: t!.slug, _program_slug: `challenge-${stamp}` })
    const row = (shop ?? [])[0]
    ok('a published calendar program is, to someone with no session', !!row)
    ok('saying it is a calendar program, how many weeks, and how many workouts', row?.kind === 'calendar' && row?.weeks === 1 && row?.workout_count === 2)
    ok('with its "what you get" checklist', JSON.stringify(row?.benefits) === JSON.stringify(['3 workouts a week', 'Form checks from me']))
    const { data: buyable } = await anon.rpc('program_buyable', { _program: prog!.id })
    ok('and it can be bought', buyable === true)

    // ---- a stranger buys it ------------------------------------------------------------------------
    const buyer = `sale-${stamp}@untapped.dev`
    const sale = {
      tenantId,
      programId: prog!.id as string,
      stripeSessionId: `cs_test_sale_${stamp}`,
      buyerEmail: buyer,
      buyerName: 'Sale Tester',
      amountCents: 2900,
      currency: 'usd',
      siteUrl: 'http://localhost:3000',
    }
    const result = await provisionProgramPurchase(admin as never, sale)
    ok('the purchase is provisioned', result.provisioned === true)

    const { data: purchase } = await admin
      .from('program_purchases')
      .select('id, client_id, provisioned_at, created_account')
      .eq('stripe_session_id', sale.stripeSessionId)
      .single()
    ok('an account was made for them, and the sale says so', !!purchase?.client_id && purchase?.created_account === true)
    ok('and the sale is marked delivered', !!purchase?.provisioned_at)
    const { data: authUser } = await admin.from('profiles').select('auth_user_id').eq('id', purchase!.client_id).single()
    if (authUser?.auth_user_id) made.users.push(authUser.auth_user_id as string)

    const { data: enrol } = await admin
      .from('client_programs')
      .select('id, start_on, purchase_id, weeks')
      .eq('purchase_id', purchase!.id)
      .single()
    ok('they are on the program, from the studio’s today', enrol?.start_on === today)
    const { data: theirs } = await admin
      .from('workout_assignments')
      .select('scheduled_on, program_id, template_id, client_program_id')
      .eq('client_program_id', enrol!.id)
      .order('scheduled_on')
    ok('both workouts are in their calendar', (theirs ?? []).length === 2)
    ok(
      'on day 1 and day 3',
      JSON.stringify((theirs ?? []).map((a) => a.scheduled_on)) ===
        JSON.stringify([programDate(today, 1, 1), programDate(today, 1, 3)]),
    )
    ok('marked as bought', (theirs ?? []).every((a) => a.program_id === prog!.id))
    const { data: scopes } = await admin
      .from('workout_templates')
      .select('scope')
      .in('id', (theirs ?? []).map((a) => a.template_id))
    ok('each their own copy', (scopes ?? []).length === 2 && scopes!.every((s) => s.scope === 'client'))

    // Stripe retries. The second delivery must change nothing.
    const replay = await provisionProgramPurchase(admin as never, sale)
    ok('a replayed webhook is refused', replay.provisioned === false)
    const { count: enrolments } = await admin
      .from('client_programs')
      .select('id', { count: 'exact', head: true })
      .eq('program_id', prog!.id)
    ok('and puts nobody on the program twice', enrolments === 1)

    // ---- an existing client, in-person, buys it ------------------------------------------------
    const client = mk()
    const { data: cAuth } = await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
    const clientId = cAuth.user!.id
    const { data: prof } = await admin.from('profiles').select('client_type').eq('id', clientId).single()
    await admin.from('profiles').update({ client_type: 'in_person' }).eq('id', clientId)
    const own = await provisionProgramPurchase(admin as never, {
      ...sale,
      stripeSessionId: `cs_test_sale_own_${stamp}`,
      buyerEmail: 'client@untapped.dev',
    })
    ok('an existing client buying it is linked, not given a second account', own.provisioned === true)
    const { data: ownPurchase } = await admin
      .from('program_purchases')
      .select('id, client_id, created_account')
      .eq('stripe_session_id', `cs_test_sale_own_${stamp}`)
      .single()
    ok('the sale is theirs, and no account was made', ownPurchase?.client_id === clientId && ownPurchase?.created_account === false)
    const { data: ownEnrol } = await admin.from('client_programs').select('id').eq('purchase_id', ownPurchase!.id).single()
    const { data: seen } = await client.from('workout_assignments').select('id').eq('client_program_id', ownEnrol!.id)
    ok('and, though in-person, they can see what they paid for', (seen ?? []).length === 2)
    await admin.from('profiles').update({ client_type: prof!.client_type }).eq('id', clientId)

    // ---- a program with nothing in it is never "delivered" -----------------------------------------
    const { data: empty } = await admin
      .from('programs')
      .insert({ tenant_id: tenantId, title: `Empty ${stamp}`, kind: 'calendar', slug: `empty-${stamp}`, price_cents: 900 })
      .select('id')
      .single()
    made.programs.push(empty!.id)
    const nothing = await provisionProgramPurchase(admin as never, {
      ...sale,
      programId: empty!.id,
      stripeSessionId: `cs_test_sale_empty_${stamp}`,
      buyerEmail: `sale-empty-${stamp}@untapped.dev`,
    })
    ok('buying an empty program is not marked delivered', nothing.provisioned === false)
    const { data: emptyPurchase } = await admin
      .from('program_purchases')
      .select('provisioned_at, client_id')
      .eq('stripe_session_id', `cs_test_sale_empty_${stamp}`)
      .single()
    ok('so it shows as not delivered in his sales list, where it can be re-sent', emptyPurchase?.provisioned_at === null)
    if (emptyPurchase?.client_id) {
      const { data: u } = await admin.from('profiles').select('auth_user_id').eq('id', emptyPurchase.client_id).single()
      if (u?.auth_user_id) made.users.push(u.auth_user_id as string)
    }
    // ...which is the after-the-fact half. The before half: a program emptied while on sale is
    // still published, and must not take anyone's money in the first place.
    await admin.from('programs').update({ is_published: true }).eq('id', empty!.id)
    const { data: emptyBuyable } = await mk().rpc('program_buyable', { _program: empty!.id })
    ok('a published program with nothing scheduled cannot be bought', emptyBuyable === false)
    const { data: emptyShop } = await mk().rpc('public_program', { _tenant_slug: t!.slug, _program_slug: `empty-${stamp}` })
    ok('and its page is told it holds no workouts, so it offers no Buy button', (emptyShop ?? [])[0]?.workout_count === 0)

    // ---- the programs sold before still deliver as they did ------------------------------------------
    const { data: fixed } = await admin
      .from('programs')
      .insert({ tenant_id: tenantId, title: `Fixed ${stamp}`, slug: `fixed-${stamp}`, price_cents: 1900 })
      .select('id')
      .single()
    made.programs.push(fixed!.id)
    await admin.from('program_templates').insert({ tenant_id: tenantId, program_id: fixed!.id, template_id: lib!.id, position: 0 })
    const old = await provisionProgramPurchase(admin as never, {
      ...sale,
      programId: fixed!.id,
      stripeSessionId: `cs_test_sale_fixed_${stamp}`,
      buyerEmail: `sale-fixed-${stamp}@untapped.dev`,
    })
    ok('an earlier (fixed) program still provisions', old.provisioned === true)
    const { data: fixedPurchase } = await admin
      .from('program_purchases')
      .select('client_id')
      .eq('stripe_session_id', `cs_test_sale_fixed_${stamp}`)
      .single()
    const { data: fixedRows } = await admin
      .from('workout_assignments')
      .select('scheduled_on, template_id, program_id, client_program_id')
      .eq('client_id', fixedPurchase!.client_id)
    ok(
      'as an undated workout from the library, no calendar',
      (fixedRows ?? []).length === 1 &&
        fixedRows![0].scheduled_on === null &&
        fixedRows![0].template_id === lib!.id &&
        fixedRows![0].client_program_id === null,
    )
    const { data: fu } = await admin.from('profiles').select('auth_user_id').eq('id', fixedPurchase!.client_id).single()
    if (fu?.auth_user_id) made.users.push(fu.auth_user_id as string)
    // It schedules nothing (no program_workouts — its workouts are program_templates), so this
    // holds the "calendar programs only" half of program_buyable: requiring a schedule of every
    // program would quietly stop the earlier ones selling.
    await admin.from('programs').update({ is_published: true }).eq('id', fixed!.id)
    const { data: fixedBuyable } = await mk().rpc('program_buyable', { _program: fixed!.id })
    ok('and can still be bought', fixedBuyable === true)

  } finally {
    await cleanup(stamp, clientTypeBefore)
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

/**
 * Everything this run made, found by its stamp rather than by variables — so a run that died
 * half-way (or a deliberately broken one, proving the suite can fail) still leaves nothing.
 */
async function cleanup(stamp: number, clientTypeBefore: { id: string; client_type: string | null } | null) {
  const { data: programs } = await admin.from('programs').select('id').like('title', `% ${stamp}`)
  const programIds = (programs ?? []).map((p) => p.id as string)
  const { data: buyers } = await admin.from('profiles').select('id, auth_user_id').like('email', `sale-%${stamp}@untapped.dev`)
  if (programIds.length) {
    await admin.from('workout_assignments').delete().in('program_id', programIds)
    await admin.from('client_programs').delete().in('program_id', programIds)
  }
  await admin.from('program_purchases').delete().like('stripe_session_id', `cs_test_sale_%${stamp}`)
  if (programIds.length) {
    await admin.from('program_templates').delete().in('program_id', programIds)
    await admin.from('programs').delete().in('id', programIds)
  }
  for (const b of buyers ?? []) {
    if (b.auth_user_id) await admin.auth.admin.deleteUser(b.auth_user_id as string)
    await admin.from('tenant_members').delete().eq('user_id', b.id)
    await admin.from('profiles').delete().eq('id', b.id)
  }
  const { data: tpls } = await admin.from('workout_templates').select('id').eq('name', `Sale Legs ${stamp}`)
  const tplIds = (tpls ?? []).map((t) => t.id as string)
  if (tplIds.length) {
    await admin.from('workout_template_items').delete().in('template_id', tplIds)
    await admin.from('workout_templates').delete().in('id', tplIds)
  }
  await admin.from('exercises').delete().eq('name', `Sale Squat ${stamp}`)
  if (clientTypeBefore) {
    await admin.from('profiles').update({ client_type: clientTypeBefore.client_type }).eq('id', clientTypeBefore.id)
  }
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
