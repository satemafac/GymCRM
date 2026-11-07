// Packages (O22, 20261107000003): editing, removing, and sending one to a single client —
// as the real trainer and clients, with the send driven through lib/package-offer-send.ts (the
// action's body) and the checkout's gate through lib/package-offers.ts.
//
// What must hold:
//   * staff edit a package; a client cannot;
//   * a package nobody has bought can be removed; one with a paid or refunded order, a
//     subscription or credit history cannot (its sales and history name it) — a pending checkout
//     does not count — and deleting a whole workspace still takes everything with it;
//   * the screen's "bought" list is the guard's rule, and staff-only;
//   * a hidden package can be bought only by a client it was sent to, until it is withdrawn; a
//     package in the shop by anyone in the workspace;
//   * sending tells the client (or a family member's guardian) in-app, linking to it;
//   * a client cannot send, read another's, or withdraw an offer; an offer's package and client
//     never change after it is made; it names this workspace's package and a client on its roster;
//   * an offer leaves both screens once the client buys it.
//
// Its clients are its own (pkg-<stamp>@untapped.dev, and a family member of one), swept by prefix
// at the start and in a finally; the last assertion compares everyone else with how the run
// found them. Resend and VAPID are cleared before any code loads, so nobody is emailed or pushed.
process.env.RESEND_API_KEY = ''
process.env.VAPID_PRIVATE_KEY = ''

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { config } from 'dotenv'

config({ path: '.env.local' })
process.env.RESEND_API_KEY = ''
process.env.VAPID_PRIVATE_KEY = ''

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

const PREFIX = 'pkg-'
const NAME = 'VERIFY PKG'
const PASSWORD = 'devpassword123'

async function sweep() {
  const { data: mine } = await admin.from('profiles').select('id, auth_user_id').like('email', `${PREFIX}%@untapped.dev`)
  const ids = (mine ?? []).map((p) => p.id as string)
  const { data: kids } = ids.length ? await admin.from('profiles').select('id').in('managed_by', ids) : { data: [] }
  const all = [...ids, ...(kids ?? []).map((k) => k.id as string)]
  if (all.length) {
    for (const table of ['notifications'] as const) await admin.from(table).delete().in('recipient_id', all)
    for (const table of ['package_offers', 'orders', 'subscriptions', 'credit_ledger', 'credit_balances'] as const) {
      await admin.from(table).delete().in('client_id', all)
    }
    await admin.from('tenant_members').delete().in('user_id', all)
    await admin.from('profiles').delete().in('id', (kids ?? []).map((k) => k.id as string))
    for (const p of mine ?? []) if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id as string)
    await admin.from('profiles').delete().in('id', ids)
  }
  const { data: pkgs } = await admin.from('packages').select('id').like('name', `${NAME}%`)
  const pkgIds = (pkgs ?? []).map((p) => p.id as string)
  if (pkgIds.length) {
    await admin.from('package_offers').delete().in('package_id', pkgIds)
    await admin.from('packages').delete().in('id', pkgIds)
  }
  const { data: rivals } = await admin.from('tenants').select('id').like('slug', `${PREFIX}rival-%`)
  for (const r of rivals ?? []) await admin.from('tenants').delete().eq('id', r.id)
}

async function dbState() {
  const count = async (table: string) => (await admin.from(table).select('id', { count: 'exact', head: true })).count ?? 0
  const out: Record<string, number> = {}
  for (const t of ['tenants', 'profiles', 'tenant_members', 'packages', 'package_offers', 'orders', 'subscriptions', 'notifications', 'credit_ledger']) {
    out[t] = await count(t)
  }
  return JSON.stringify(out)
}

async function login(email: string, tenantId: string) {
  const { data: u, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
  if (error || !u.user) throw new Error(`createUser ${email}: ${error?.message}`)
  await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: u.user.id, role: 'client', status: 'active' })
  const db = mk()
  await db.auth.signInWithPassword({ email, password: PASSWORD })
  return { db, id: u.user.id }
}

async function run() {
  const { sendOfferAndNotify } = await import('../src/lib/package-offer-send')
  const { purchasablePackage, getOpenOffers, getWaitingOffers, getPackagesInUse } = await import('../src/lib/package-offers')
  type Db = Parameters<typeof purchasablePackage>[0]
  const as = (c: SupabaseClient) => c as unknown as Db

  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const trainer = mk()
    await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: PASSWORD })
    const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
    const tenantId = t!.id as string
    const a = await login(`${PREFIX}a-${stamp}@untapped.dev`, tenantId)
    const b = await login(`${PREFIX}b-${stamp}@untapped.dev`, tenantId)
    await admin.from('profiles').update({ full_name: 'Pkg Alex' }).eq('id', a.id)
    const { data: kid } = await admin.from('profiles').insert({ full_name: `Pkg Kid ${stamp}`, managed_by: a.id }).select('id').single()
    const kidId = kid!.id as string
    await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: kidId, role: 'client', status: 'active' })

    const make = async (suffix: string, extra: Record<string, unknown> = {}) => {
      const { data, error } = await trainer
        .from('packages')
        .insert({ tenant_id: tenantId, name: `${NAME} ${suffix} ${stamp}`, session_count: 10, price_cents: 40000, ...extra })
        .select('id')
        .single()
      if (error || !data) throw new Error(`package ${suffix}: ${error?.message}`)
      return data.id as string
    }
    const order = (pkg: string, status: string, client = a.id, created_at?: string) =>
      admin.from('orders').insert({
        tenant_id: tenantId,
        client_id: client,
        package_id: pkg,
        session_count: 10,
        amount_cents: 40000,
        currency: 'usd',
        status,
        ...(created_at ? { created_at } : {}),
      })

    // ---- editing ---------------------------------------------------------------------------
    const p1 = await make('edit')
    const edited = await trainer.from('packages').update({ name: `${NAME} edited ${stamp}`, price_cents: 45000, session_count: 12 }).eq('id', p1).select('price_cents, session_count')
    ok('the trainer edits a package', !edited.error && edited.data?.[0]?.price_cents === 45000 && edited.data?.[0]?.session_count === 12)
    const byClient = await a.db.from('packages').update({ price_cents: 1 }).eq('id', p1).select('id')
    ok('a client cannot', (byClient.data ?? []).length === 0)

    // ---- removing ----------------------------------------------------------------------------
    const unbought = await make('unbought')
    const gone = await trainer.from('packages').delete().eq('id', unbought).select('id')
    ok('a package nobody has bought is removed', !gone.error && gone.data?.length === 1)

    const bought = await make('bought')
    await order(bought, 'paid')
    const refused = await trainer.from('packages').delete().eq('id', bought).select('id')
    ok('one with a paid order is refused, by name', /package_in_use/.test(refused.error?.message ?? ''))
    const { data: still } = await admin.from('packages').select('id').eq('id', bought)
    ok('and is still there', (still ?? []).length === 1)

    const refunded = await make('refunded')
    await order(refunded, 'refunded')
    ok('a refunded order counts too — it is still a sale on record', /package_in_use/.test((await trainer.from('packages').delete().eq('id', refunded)).error?.message ?? ''))

    const pending = await make('pending')
    await order(pending, 'pending')
    const abandoned = await trainer.from('packages').delete().eq('id', pending).select('id')
    ok('an abandoned checkout does not stop a removal', !abandoned.error && abandoned.data?.length === 1)

    const subbed = await make('sub', { kind: 'subscription', interval: 'month' })
    await admin.from('subscriptions').insert({ tenant_id: tenantId, client_id: a.id, package_id: subbed, sessions_per_cycle: 8 })
    ok('nor can one somebody subscribes to', /package_in_use/.test((await trainer.from('packages').delete().eq('id', subbed)).error?.message ?? ''))

    const credited = await make('ledger')
    const grant = await admin.rpc('grant_credits', {
      _tenant: tenantId,
      _client: b.id,
      _amount: 1,
      _type: 'purchase',
      _note: `${NAME} ${stamp}`,
      _order: null,
      _subscription: null,
      _package: credited,
      _expires_at: null,
    })
    ok('nor one in a client’s credit history', !grant.error && /package_in_use/.test((await trainer.from('packages').delete().eq('id', credited)).error?.message ?? ''))

    const inUse = await getPackagesInUse(as(trainer), tenantId)
    ok(
      'the screen’s "bought" list is the guard’s rule',
      inUse.has(bought) && inUse.has(refunded) && inUse.has(subbed) && inUse.has(credited) && !inUse.has(p1),
    )
    ok('and a client gets none of it', (await getPackagesInUse(as(a.db), tenantId)).size === 0)
    ok('nobody signed out can ask', !!(await mk().rpc('packages_in_use', { _tenant: tenantId })).error)

    // Deleting a whole workspace must still take its bought packages with it.
    const { data: rival } = await admin.from('tenants').insert({ name: `Pkg Rival ${stamp}`, slug: `${PREFIX}rival-${stamp}` }).select('id').single()
    const rivalId = rival!.id as string
    await admin.from('tenant_members').insert({ tenant_id: rivalId, user_id: b.id, role: 'client', status: 'active' })
    const { data: rp } = await admin.from('packages').insert({ tenant_id: rivalId, name: `${NAME} rival ${stamp}`, session_count: 1, price_cents: 100 }).select('id').single()
    const rivalPkg = rp!.id as string
    await admin.from('orders').insert({ tenant_id: rivalId, client_id: b.id, package_id: rivalPkg, session_count: 1, amount_cents: 100, currency: 'usd', status: 'paid' })

    // ---- sending -----------------------------------------------------------------------------
    const hidden = await make('hidden', { is_active: false })
    const shop = await make('shop')
    const can = async (db: SupabaseClient, pkg: string, target: string) => !('error' in (await purchasablePackage(as(db), { packageId: pkg, tenantId, targetClientId: target })))
    ok('a package in the shop can be bought by any client', await can(b.db, shop, b.id))
    ok('a hidden one cannot, unsent', !(await can(a.db, hidden, a.id)))

    const sent = await sendOfferAndNotify(as(trainer), { tenantId, packageId: hidden, clientId: a.id })
    ok('the trainer sends it to one client', !!sent.ok && !sent.error)
    ok('it is on their screen', (await getOpenOffers(as(a.db), tenantId, a.id)).some((p) => p.id === hidden))
    ok('and they can buy it', await can(a.db, hidden, a.id))
    const { data: bell } = await a.db.from('notifications').select('title, body, link, type').eq('type', 'package_offered')
    ok(
      'they are told, in-app, linking to it — a short title, the package in the body',
      (bell ?? []).length === 1 && bell![0].link === '/dashboard#buy' && bell![0].title === 'A package from your trainer' && bell![0].body.includes(`${NAME} hidden`) && bell![0].body.includes('$400.00'),
    )
    ok('another client still cannot buy it', !(await can(b.db, hidden, b.id)))
    ok('nor see the offer', ((await b.db.from('package_offers').select('id').eq('package_id', hidden)).data ?? []).length === 0)

    const waiting = await getWaitingOffers(as(trainer), tenantId)
    const mineWaiting = waiting.find((o) => o.packageId === hidden && o.clientId === a.id)
    ok('the trainer sees it waiting, with their name', mineWaiting?.clientName === 'Pkg Alex')
    ok('and a client sees no workspace list', ((await a.db.rpc('waiting_package_offers', { _tenant: tenantId })).data ?? []).length === 0)

    const forge = await a.db.from('package_offers').insert({ tenant_id: tenantId, package_id: hidden, client_id: b.id })
    ok('a client cannot send one', !!forge.error)
    const { data: offerRow } = await admin.from('package_offers').select('id').eq('package_id', hidden).eq('client_id', a.id).single()
    const offerId = offerRow!.id as string
    const selfWithdraw = await a.db.from('package_offers').update({ withdrawn_at: new Date().toISOString() }).eq('id', offerId).select('id')
    ok('or withdraw one', (selfWithdraw.data ?? []).length === 0)
    const rewrite = await trainer.from('package_offers').update({ client_id: b.id }).eq('id', offerId)
    ok('an offer’s client never changes, not even by the trainer', !!rewrite.error)

    const outsider = await admin.from('profiles').insert({ full_name: `Pkg Outsider ${stamp}`, managed_by: a.id }).select('id').single()
    const offRoster = await sendOfferAndNotify(as(trainer), { tenantId, packageId: hidden, clientId: outsider.data!.id as string })
    ok('it goes only to someone on the roster', /roster/.test(offRoster.error ?? ''))
    await admin.from('profiles').delete().eq('id', outsider.data!.id)
    const foreign = await sendOfferAndNotify(as(trainer), { tenantId, packageId: rivalPkg, clientId: a.id })
    ok('and only names this workspace’s packages', !!foreign.error)

    // A family member's offer reaches the guardian, who buys on their behalf.
    await sendOfferAndNotify(as(trainer), { tenantId, packageId: hidden, clientId: kidId })
    const { data: kidBell } = await a.db.from('notifications').select('title, recipient_id').eq('type', 'package_offered').like('title', 'A package for %')
    ok('a family member’s offer tells their guardian, by the child’s name', (kidBell ?? []).length === 1 && kidBell![0].recipient_id === a.id && kidBell![0].title === `A package for Pkg Kid ${stamp}`)
    ok('who sees it on the child’s screen and can buy it', (await getOpenOffers(as(a.db), tenantId, kidId)).some((p) => p.id === hidden) && (await can(a.db, hidden, kidId)))

    // Withdrawn: gone from their screen and the checkout.
    await sendOfferAndNotify(as(trainer), { tenantId, packageId: hidden, clientId: b.id })
    ok('sent to a second client, they can buy it', await can(b.db, hidden, b.id))
    const { data: bOffer } = await admin.from('package_offers').select('id').eq('package_id', hidden).eq('client_id', b.id).single()
    const withdrawn = await trainer.from('package_offers').update({ withdrawn_at: new Date().toISOString() }).eq('id', bOffer!.id).select('id')
    ok('the trainer withdraws it', withdrawn.data?.length === 1)
    ok('and then they cannot', !(await can(b.db, hidden, b.id)) && (await getOpenOffers(as(b.db), tenantId, b.id)).length === 0)
    ok('nor is it waiting any more', !(await getWaitingOffers(as(trainer), tenantId)).some((o) => o.id === bOffer!.id))

    // Bought: it leaves both screens.
    await order(hidden, 'paid', a.id, new Date(Date.now() + 60_000).toISOString())
    ok('once they buy it, it leaves their screen', !(await getOpenOffers(as(a.db), tenantId, a.id)).some((p) => p.id === hidden))
    ok('and the trainer’s', !(await getWaitingOffers(as(trainer), tenantId)).some((o) => o.packageId === hidden && o.clientId === a.id))

    // And the workspace with a bought package still deletes, whole.
    const dropped = await admin.from('tenants').delete().eq('id', rivalId).select('id')
    ok('deleting a workspace still takes its bought packages with it', !dropped.error && dropped.data?.length === 1)
  } finally {
    await sweep()
  }
  ok('everyone else is as the run found them', (await dbState()) === before)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch(async (e) => {
  console.error(e)
  await sweep().catch(() => {})
  process.exit(1)
})
