// An online package needs no session count (O30, his email of 2026-11-26: "the system currently
// prevents me from creating a package without entering a session count").
//
// What must hold:
//   * one wording everywhere: "Online coaching" for a package with no sessions, never "0 sessions";
//   * the form: blank means none (0), and is no longer required; a negative count is still refused;
//   * a trainer can create one, and it is in the shop;
//   * buying one, through the real fulfilment: the order is paid, no credit is granted and no
//     "+0" lands in the client's ledger; a renewal of one records nothing;
//   * the trainer's purchase email doesn't promise credits that don't exist.
//
// The studio is the suite's own (op-<stamp>), swept by prefix at the start and in a finally; the
// last assertion compares everyone else with how the run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hasNoSessions, packageDetail, sessionsText } from '../src/lib/package-text'
import { packageSchema } from '../src/lib/validators'

config({ path: '.env.local' })
delete process.env.RESEND_API_KEY
delete process.env.VAPID_PRIVATE_KEY

const BASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const admin = createClient(BASE, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const mk = () => createClient(BASE, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean, got?: unknown) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : `   got: ${JSON.stringify(got)}`}`)
}
const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

const PREFIX = 'op-'
const PASSWORD = 'devpassword123'

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    for (const table of ['credit_ledger', 'credit_balances', 'orders', 'subscriptions', 'packages', 'notifications', 'tenant_members'] as const) {
      await admin.from(table).delete().eq('tenant_id', t.id)
    }
    await admin.from('tenants').delete().eq('id', t.id)
  }
  const { data: people } = await admin.from('profiles').select('id, auth_user_id').or(`email.like.${PREFIX}%@untapped.dev,full_name.like.OP %`)
  for (const p of people ?? []) {
    if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id as string)
    await admin.from('profiles').delete().eq('id', p.id)
  }
}

async function dbState() {
  const count = async (table: string) => (await admin.from(table).select('id', { count: 'exact', head: true })).count ?? 0
  const out: Record<string, number> = {}
  for (const t of ['tenants', 'profiles', 'packages', 'orders', 'credit_ledger', 'subscriptions', 'notifications']) out[t] = await count(t)
  return JSON.stringify(out)
}

async function run() {
  // ---- one wording (pure) ---------------------------------------------------------------------
  ok('no sessions is "Online coaching", blank or 0', sessionsText(0) === 'Online coaching' && sessionsText(null) === 'Online coaching' && hasNoSessions(0))
  ok('sessions read as before', sessionsText(10) === '10 sessions' && sessionsText(1) === '1 session' && sessionsText(8, 'subscription', 'month') === '8 sessions a month')
  const online = { kind: 'subscription', session_count: 0, price_cents: 19900, currency: 'usd', interval: 'month' }
  ok('an online plan in the shop: "Online coaching · $199.00 a month"', packageDetail(online) === 'Online coaching · $199.00 a month', packageDetail(online))
  ok('a pack: "10 sessions · $400.00"', packageDetail({ kind: 'package', session_count: 10, price_cents: 40000, currency: 'usd', interval: null }) === '10 sessions · $400.00')

  // ---- the form ------------------------------------------------------------------------------------
  const parse = (sessionCount: unknown) => packageSchema.safeParse({ name: 'Online coaching', kind: 'subscription', sessionCount, priceCents: '19900', interval: 'month' })
  const blank = parse('')
  ok('blank sessions are accepted, as none', blank.success && blank.data.sessionCount === 0, blank.success ? blank.data.sessionCount : blank.error.issues[0])
  ok('and a count still reads as a count', parse('10').success && (parse('10') as { data: { sessionCount: number } }).data.sessionCount === 10)
  ok('a negative count is still refused', !parse('-1').success)
  const pm = read('src/components/scheduling/package-manager.tsx')
  const inputs = (pm.match(/<Input\b[\s\S]*?\/>/g) ?? []).filter((i) => /name="sessionCount"/.test(i))
  ok('neither form requires sessions, and neither starts at 10', inputs.length === 2 && inputs.every((i) => !/\brequired\b/.test(i) && !/defaultValue="10"/.test(i)), inputs)
  ok('…and both say blank is online coaching', (pm.match(/Leave blank for online coaching\./g) ?? []).length === 2)
  ok('the shop, the offer and the trainer’s list share one wording',
    /packageDetail\(p\)/.test(read('src/components/booking/buy-packages.tsx')) && /const detail = \(p: PackageRow\) => packageDetail\(p\)/.test(pm)
    && /import \{ packageDetail, sessionsText \} from '@\/lib\/package-text'/.test(read('src/lib/notifications.ts')))
  ok('the purchase email promises credits only when there are some', /hasNoSessions\(opts\.sessions\) \? '' : '<p>The credits are already on their account/.test(read('src/lib/email.ts')))

  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const { data: t } = await admin.from('tenants').insert({ name: `OP ${stamp}`, slug: `${PREFIX}${stamp}`, policies: {} }).select('id').single()
    const tenantId = t!.id as string
    const login = async (who: string, role: 'owner' | 'client') => {
      const email = `${PREFIX}${who}-${stamp}@untapped.dev`
      const { data: u, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
      if (error || !u.user) throw new Error(`createUser: ${error?.message}`)
      await admin.from('profiles').update({ full_name: `OP ${who}`, client_type: role === 'client' ? 'virtual' : null }).eq('id', u.user.id)
      await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: u.user.id, role, status: 'active' })
      const db = mk()
      await db.auth.signInWithPassword({ email, password: PASSWORD })
      return { db, id: u.user.id }
    }
    const owner = await login('owner', 'owner')
    const client = await login('client', 'client')

    // ---- the trainer creates one; it is in the shop ---------------------------------------------------
    const made = await owner.db.from('packages').insert({
      tenant_id: tenantId, name: `OP Online coaching ${stamp}`, kind: 'subscription', session_count: 0, price_cents: 19900, interval: 'month',
    }).select('id').single()
    ok('the trainer creates an online package with no sessions', !made.error && !!made.data, made.error?.message)
    const { data: shop } = await client.db.from('packages').select('id, session_count').eq('tenant_id', tenantId).eq('is_active', true)
    ok('and the client sees it in the shop', (shop ?? []).some((p) => p.id === made.data?.id && p.session_count === 0))

    // ---- buying one, through the real fulfilment ------------------------------------------------------
    const { fulfillOrder, fulfillSubscriptionCycle } = await import('../src/lib/stripe-fulfill')
    const { data: order } = await admin.from('orders').insert({
      tenant_id: tenantId, client_id: client.id, package_id: made.data!.id, session_count: 0, amount_cents: 19900, currency: 'usd', status: 'pending',
    }).select('id').single()
    const result = await fulfillOrder(admin as never, order!.id)
    const { data: after } = await admin.from('orders').select('status').eq('id', order!.id).single()
    const { count: ledger } = await admin.from('credit_ledger').select('id', { count: 'exact', head: true }).eq('client_id', client.id)
    ok('buying it marks the order paid', after?.status === 'paid', after)
    ok('and grants no credits — not even a "+0" line in their history', result.granted === false && ledger === 0, { result, ledger })
    const renew = await fulfillSubscriptionCycle(admin as never, {
      tenantId, clientId: client.id, packageId: made.data!.id, subscriptionId: null, sessions: 0, invoiceId: `in_${PREFIX}${stamp}`,
    })
    const { count: ledger2 } = await admin.from('credit_ledger').select('id', { count: 'exact', head: true }).eq('client_id', client.id)
    ok('a renewal of it grants nothing either', renew.granted === false && ledger2 === 0, { renew, ledger2 })
  } finally {
    await sweep()
  }
  ok('everyone else is as the run found them', (await dbState()) === before)

  console.log(`\n${pass} passed, ${fail} failed`)
  if (fail > 0) process.exit(1)
}

run().catch(async (e) => {
  console.error(e)
  await sweep()
  process.exit(1)
})
