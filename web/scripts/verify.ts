// Phase 0 runtime verification: exercises auth + RLS tenant isolation through the real
// auth path (not the service role). Run after `pnpm db:reset && pnpm seed`:  pnpm verify
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'

config({ path: '.env.local' })

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anon = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!

function client() {
  return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
}

let failures = 0
function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures++
}

async function main() {
  // Tenant A: the seeded trainer (owner).
  const a = client()
  const { error: aErr } = await a.auth.signInWithPassword({
    email: 'trainer@untapped.dev',
    password: 'devpassword123',
  })
  check('sign in as seeded trainer (tenant A)', !aErr, aErr?.message)

  // Tenant B: a fresh trainer who creates their own tenant.
  const b = client()
  const bEmail = 'trainerB@untapped.dev'
  await b.auth.signInWithPassword({ email: bEmail, password: 'devpassword123' }).then(async (r) => {
    if (r.error) {
      const { error } = await b.auth.signUp({
        email: bEmail,
        password: 'devpassword123',
        options: { data: { full_name: 'Trainer B' } },
      })
      if (error) throw error
      const { error: rpcErr } = await b.rpc('create_tenant', {
        _name: 'Rival Fitness',
        _slug: 'rival-fitness',
        _branding: { theme: 'dark' },
      })
      if (rpcErr && !rpcErr.message.includes('duplicate')) throw rpcErr
    }
  })
  check('sign in / create tenant B', true)

  // Each trainer sees exactly one tenant — their own.
  const { data: aTenants } = await a.from('tenants').select('slug')
  const { data: bTenants } = await b.from('tenants').select('slug')
  check('trainer A sees only tenant A', aTenants?.length === 1 && aTenants[0].slug === 'untapped-potential', JSON.stringify(aTenants))
  check('trainer B sees only tenant B', bTenants?.length === 1 && bTenants[0].slug === 'rival-fitness', JSON.stringify(bTenants))

  // Cross-tenant member isolation: A cannot see B's members and vice-versa.
  const { data: aMembers } = await a.from('tenant_members').select('role, tenant_id')
  const aTenantIds = new Set((aMembers ?? []).map((m) => m.tenant_id))
  check('trainer A sees only their own tenant members', aTenantIds.size === 1)

  // A client belongs to tenant A (from the seed).
  const c = client()
  const { error: cErr } = await c.auth.signInWithPassword({
    email: 'client@untapped.dev',
    password: 'devpassword123',
  })
  check('sign in as seeded client', !cErr, cErr?.message)
  const { data: cTenants } = await c.from('tenants').select('slug')
  check('client sees only their trainer tenant', cTenants?.length === 1 && cTenants[0].slug === 'untapped-potential', JSON.stringify(cTenants))

  console.log(failures === 0 ? '\nALL CHECKS PASSED ✓' : `\n${failures} CHECK(S) FAILED ✗`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
