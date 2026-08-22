// Proves the onboarding / profile boundary:
//   - a client can write their own intake fields and stamp onboarded_at
//   - a client CANNOT write another client's profile (the whole point of profiles_update_self)
//   - a guardian can onboard a login-less dependent
//   - onboarded_at, once set, is the client's own to change on their own row only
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

async function run() {
  const client = mk()
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin
    .from('tenants')
    .select('id')
    .eq('slug', 'untapped-potential')
    .single()
  const { data: cp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'client@untapped.dev')
    .single()

  // --- a client writes their own intake ------------------------------------
  // client_type was in this payload until 2026-08-22 and is deliberately gone. It is no
  // longer part of the intake: it decides whether someone sees programming that is sold
  // separately, so the trainer owns it and a profiles trigger refuses the column to anyone
  // else. Leaving it here would assert the escalation path rather than the intake.
  // verify-gating.mjs covers the refusal.
  const { data: updated, error: updErr } = await client
    .from('profiles')
    .update({
      gender: 'Female',
      birth_date: '1990-01-15',
      height_cm: 170.18,
      weight_kg: 68.04,
      goals: 'Squat 225',
      limitations: 'None',
      training_frequency: '3-4x / week',
      onboarded_at: new Date().toISOString(),
    })
    .eq('id', cp.id)
    .select('goals, onboarded_at')
  ok('client updates their own intake fields', !updErr && (updated ?? [])[0]?.goals === 'Squat 225')
  ok('client stamps their own onboarded_at', !!(updated ?? [])[0]?.onboarded_at)

  // The whole intake write must not be collateral damage of the client_type guard: a client
  // saving their goals with no interest in their type still has to succeed.
  //
  // Pick a value that differs from whatever they currently have — the guard fires on a
  // CHANGE, so hardcoding 'hybrid' silently passed whenever the seed had already set it.
  const { data: current } = await admin
    .from('profiles')
    .select('client_type')
    .eq('id', cp.id)
    .single()
  const otherType = current.client_type === 'in_person' ? 'hybrid' : 'in_person'
  const { error: withTypeErr } = await client
    .from('profiles')
    .update({ goals: 'Squat 235', client_type: otherType })
    .eq('id', cp.id)
  ok('a client naming client_type in an intake save is refused outright', !!withTypeErr)
  const { data: unchanged } = await admin
    .from('profiles')
    .select('goals')
    .eq('id', cp.id)
    .single()
  ok('...and the rest of that write is rolled back with it', unchanged.goals === 'Squat 225')

  // --- another client is off-limits ----------------------------------------
  await admin.from('profiles').delete().eq('full_name', 'VERIFY Onboard Other')
  // profiles carries no tenant_id — tenancy is via tenant_members. A bare login-less
  // profile is enough to prove the cross-client write is refused.
  const { data: other, error: otherErr } = await admin
    .from('profiles')
    .insert({ full_name: 'VERIFY Onboard Other', goals: 'original' })
    .select('id')
    .single()
  if (otherErr) throw otherErr

  const { data: forged } = await client
    .from('profiles')
    .update({ goals: 'tampered', onboarded_at: new Date().toISOString() })
    .eq('id', other.id)
    .select('id')
  ok("client CANNOT update another client's profile", (forged ?? []).length === 0)

  const { data: stillOriginal } = await admin
    .from('profiles')
    .select('goals')
    .eq('id', other.id)
    .single()
  ok("the other client's data is untouched", stillOriginal.goals === 'original')

  // --- guardian onboards a dependent ---------------------------------------
  await admin.from('profiles').delete().eq('full_name', 'VERIFY Onboard Kid')
  const { data: kid } = await client.rpc('add_dependent', {
    _tenant: t.id,
    _full_name: 'VERIFY Onboard Kid',
  })
  const { data: kidUpdated } = await client
    .from('profiles')
    .update({ goals: 'Learn to swim', onboarded_at: new Date().toISOString() })
    .eq('id', kid)
    .select('goals')
  ok('guardian can onboard their dependent', (kidUpdated ?? [])[0]?.goals === 'Learn to swim')

  // cleanup
  await admin.from('profiles').delete().eq('id', other.id)
  await admin.from('profiles').delete().eq('id', kid)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
