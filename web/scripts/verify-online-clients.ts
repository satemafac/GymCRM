// Online clients have no sessions (O29, his email of 2026-11-26: "online clients do not receive
// in-person sessions") — through the real loaders, as the real roles.
//
// What must hold:
//   * the rule: only an ONLINE client ('virtual') has no sessions; in person, hybrid and
//     unclassified keep theirs;
//   * an online client's first tab is "Today", everyone else's "Sessions";
//   * Running low (getRenewalRadar, as the trainer) never lists an online client for sessions —
//     out of them, low, expiring — but still lists one whose subscription stopped renewing;
//     and it reads the type, so marking the client in person puts them back;
//   * the family switcher carries each person's own type, so a parent on sessions managing a
//     child who trains online sees the child's page without a balance, and their own with one;
//   * Today hides the balance and the ledger behind that rule.
//
// The studio is the suite's own (oc-<stamp>), swept by prefix at the start and in a finally; the
// last assertion compares everyone else with how the run found them.
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hasSessions } from '../src/lib/client-type'
import { clientNav } from '../src/lib/nav'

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

const PREFIX = 'oc-'
const PASSWORD = 'devpassword123'

async function sweep() {
  const { data: tenants } = await admin.from('tenants').select('id').like('slug', `${PREFIX}%`)
  for (const t of tenants ?? []) {
    for (const table of ['notifications', 'subscriptions', 'packages', 'tenant_members'] as const) {
      await admin.from(table).delete().eq('tenant_id', t.id)
    }
    await admin.from('tenants').delete().eq('id', t.id)
  }
  // Dependents first: they hang off their guardian's profile.
  const { data: people } = await admin.from('profiles').select('id, auth_user_id, managed_by')
    .or(`email.like.${PREFIX}%@untapped.dev,full_name.like.OC %`)
  for (const p of [...(people ?? [])].sort((a, b) => Number(!a.managed_by) - Number(!b.managed_by))) {
    if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id as string)
    await admin.from('profiles').delete().eq('id', p.id)
  }
}

async function dbState() {
  const count = async (table: string) => (await admin.from(table).select('id', { count: 'exact', head: true })).count ?? 0
  const out: Record<string, number> = {}
  for (const t of ['tenants', 'profiles', 'tenant_members', 'subscriptions', 'packages', 'notifications']) out[t] = await count(t)
  return JSON.stringify(out)
}

async function run() {
  // ---- the rule and the tab (pure) ---------------------------------------------------------------
  ok('only an online client has no sessions', hasSessions('virtual') === false)
  ok('in person, hybrid and unclassified keep theirs',
    hasSessions('in_person') && hasSessions('hybrid') && hasSessions(null) && hasSessions(undefined))
  const label = (s?: boolean) => clientNav({ activity: 0, messages: 0, hasProgramming: true, hasSessions: s })[0]
  ok('an online client’s first tab is "Today"', label(false).label === 'Today' && label(false).href === '/dashboard', label(false))
  ok('everyone else’s is still "Sessions" (and that is the default)', label(true).label === 'Sessions' && label().label === 'Sessions')
  const page = readFileSync(join(__dirname, '..', 'src', 'app', 'dashboard', 'page.tsx'), 'utf8')
  ok('Today reads the rule for whoever is being viewed', /const showSessions = hasSessions\(managed\.find\(\(m\) => m\.id === activeId\)\?\.clientType\)/.test(page))
  ok('the page itself is "Today" for them, like its tab',
    /\{ctx\.isCoach \|\| !hasSessions\(ctx\.clientType\) \? 'Today' : 'My sessions'\}/.test(page))
  ok('…and hides the balance and the ledger behind it', (page.match(/\{showSessions && \(/g) ?? []).length === 2
    && /\{showSessions && \(\s*<section[\s\S]{0,400}Sessions remaining/.test(page)
    && /\{showSessions && \(\s*<CreditHistory/.test(page))

  await sweep()
  const before = await dbState()
  const stamp = Date.now()

  try {
    const { data: t, error: tErr } = await admin.from('tenants').insert({ name: `OC ${stamp}`, slug: `${PREFIX}${stamp}`, policies: {} }).select('id').single()
    if (tErr || !t) throw new Error(`tenant: ${tErr?.message}`)
    const tenantId = t.id as string

    const login = async (who: string, role: 'owner' | 'client', type: string | null = null) => {
      const email = `${PREFIX}${who}-${stamp}@untapped.dev`
      const { data: u, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
      if (error || !u.user) throw new Error(`createUser: ${error?.message}`)
      await admin.from('profiles').update({ full_name: `OC ${who}`, client_type: type }).eq('id', u.user.id)
      await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: u.user.id, role, status: 'active' })
      const db = mk()
      await db.auth.signInWithPassword({ email, password: PASSWORD })
      return { db, id: u.user.id }
    }
    const owner = await login('owner', 'owner')
    const parent = await login('parent', 'client', 'in_person')

    const person = async (name: string, type: string | null, managedBy: string | null = null) => {
      const { data, error } = await admin.from('profiles')
        .insert({ full_name: `OC ${name} ${stamp}`, client_type: type, managed_by: managedBy }).select('id').single()
      if (error || !data) throw new Error(`profile ${name}: ${error?.message}`)
      await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: data.id, role: 'client', status: 'active' })
      return data.id as string
    }
    const online = await person('online', 'virtual')
    const inPerson = await person('inperson', 'in_person')
    const unset = await person('unset', null)
    const hybrid = await person('hybrid', 'hybrid')
    const onlineLapsed = await person('lapsed', 'virtual')
    const child = await person('child', 'virtual', parent.id)

    // A monthly online plan that stopped renewing.
    const { data: pkg } = await admin.from('packages').insert({
      tenant_id: tenantId, name: `OC online ${stamp}`, kind: 'subscription', session_count: 0, price_cents: 19900, interval: 'month',
    }).select('id').single()
    await admin.from('subscriptions').insert({ tenant_id: tenantId, client_id: onlineLapsed, package_id: pkg!.id, sessions_per_cycle: 0, status: 'canceled' })

    // ---- Running low, through the real loader, as the trainer ------------------------------------
    const { getRenewalRadar } = await import('../src/lib/renewal-data')
    const radar = async () => new Map((await getRenewalRadar(owner.db as never, tenantId)).map((r) => [r.clientId, r]))
    let rows = await radar()
    ok('an online client with no sessions is not "out of sessions"', !rows.has(online) && !rows.has(child))
    ok('in person, unclassified and hybrid clients with none are',
      rows.get(inPerson)?.detail === 'Out of sessions' && rows.get(unset)?.detail === 'Out of sessions' && rows.get(hybrid)?.detail === 'Out of sessions',
      [rows.get(inPerson)?.detail, rows.get(unset)?.detail, rows.get(hybrid)?.detail])
    ok('an online plan that stopped renewing still is — that is churn', rows.get(onlineLapsed)?.detail === 'Subscription cancelled', rows.get(onlineLapsed))

    await admin.from('profiles').update({ client_type: 'in_person' }).eq('id', online)
    rows = await radar()
    ok('it reads the type: marked in person, they are back on it', rows.get(online)?.detail === 'Out of sessions', rows.get(online))
    await admin.from('profiles').update({ client_type: 'virtual' }).eq('id', online)
    ok('and marked online again, off it', !(await radar()).has(online))

    // ---- the family switcher: each person's own type ---------------------------------------------
    const { getManagedClients } = await import('../src/lib/scheduling-data')
    const managed = await getManagedClients(parent.db as never, tenantId, parent.id)
    const me = managed.find((m) => m.isSelf)
    const kid = managed.find((m) => m.id === child)
    ok('the parent is on sessions', me?.clientType === 'in_person' && hasSessions(me?.clientType), me)
    ok('their child trains online, so the child’s page has no balance', kid?.clientType === 'virtual' && !hasSessions(kid?.clientType), kid)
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
