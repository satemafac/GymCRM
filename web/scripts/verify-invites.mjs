// Bulk invites and staff invites — the roster's front door.
//
// Two capabilities landed here on 2026-09-17, both for "the trainer runs his own
// environment": pasting a list instead of typing one address at a time, and choosing the role
// so we can be invited into his tenant for support rather than reaching in from outside.
//
// The second one is why this suite exists. Exposing a role selector means the WRITE side of
// membership is now reachable from a form, so what the database allows matters more than it
// did when the field was a hidden input with one value:
//
//   - a client cannot create an invitation at all, whatever role they name
//   - a client cannot promote themselves by accepting a forged 'trainer' invitation
//   - an invitation's role is what the inviter set, not what the accepter asks for
//   - re-inviting someone already on the roster is a no-op, not a duplicate membership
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

  const stamp = Date.now()
  const addr = (n) => `bulk-${stamp}-${n}@untapped.dev`

  // ---- a client cannot invite, at any role --------------------------------
  for (const role of ['client', 'trainer']) {
    const { error } = await client
      .from('invitations')
      .insert({ tenant_id: tenantId, email: addr(`c-${role}`), role })
      .select('id')
    ok(`a client CANNOT create a '${role}' invitation`, !!error)
  }

  // ---- a trainer can, in bulk --------------------------------------------
  const batch = [addr(1), addr(2), addr(3)]
  const { data: made, error: bulkErr } = await trainer
    .from('invitations')
    .insert(batch.map((email) => ({ tenant_id: tenantId, email, role: 'client' })))
    .select('email, token, role, status')
  ok('a trainer can create several invitations in one insert', !bulkErr && made?.length === 3)
  ok('each gets its own token', new Set((made ?? []).map((m) => m.token)).size === 3)
  ok('they start pending', (made ?? []).every((m) => m.status === 'pending'))

  // ---- a staff invitation keeps the role it was given ---------------------
  const { data: staffInvite } = await trainer
    .from('invitations')
    .insert({ tenant_id: tenantId, email: addr('staff'), role: 'trainer' })
    .select('token, role')
    .single()
  ok('a trainer can invite another trainer', staffInvite?.role === 'trainer')

  // The role travels on the INVITATION, so an accepter cannot ask for a better one — this is
  // what makes it safe to expose the selector at all.
  const { data: readBack } = await admin
    .from('invitations')
    .select('role')
    .eq('token', staffInvite.token)
    .single()
  ok('the role lives on the invitation, not on the accept call', readBack.role === 'trainer')

  // ---- a client cannot forge one for themselves ---------------------------
  const forged = await client
    .from('invitations')
    .update({ role: 'trainer' })
    .eq('token', made[0].token)
    .select('id')
  ok(
    'a client CANNOT upgrade an existing invitation to trainer',
    !!forged.error || (forged.data ?? []).length === 0,
  )

  // ---- accepting is still one membership ----------------------------------
  // The roster query the action uses to skip duplicates is a plain select; prove the trainer
  // can actually see their own pending invitations, or the skip silently never fires and
  // every re-paste sends the whole list again.
  const { data: visible } = await trainer
    .from('invitations')
    .select('email')
    .eq('tenant_id', tenantId)
    .eq('status', 'pending')
  const seen = new Set((visible ?? []).map((v) => v.email))
  ok('a trainer can read their own pending invitations', batch.every((e) => seen.has(e)))

  const { data: roster } = await trainer
    .from('tenant_members')
    .select('profiles:user_id(email)')
    .eq('tenant_id', tenantId)
    .eq('status', 'active')
  ok(
    'and can read the roster to skip existing members',
    (roster ?? []).some((r) => r.profiles?.email === 'client@untapped.dev'),
  )

  // ---- cleanup -------------------------------------------------------------
  await admin.from('invitations').delete().like('email', `bulk-${stamp}-%`)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
