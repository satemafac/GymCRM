// Client tags: staff-only segmentation, scoped to one tenant.
//
// Asserts as the ROLES THE APP ACTUALLY RUNS AS — the trainer's own RLS-scoped client, and the
// client's. A suite that swaps in the service role proves nothing about RLS, which is how the
// renewal radar shipped a feature that could never work (see verify-renewal.mjs).
//
// The interesting boundary here is the CLIENT one. Tags are internal CRM notes — "lapsed",
// "price-sensitive" — so a client must not be able to read even their own. That is a product
// decision enforced by the absence of any client-facing policy, and it is the assertion most
// likely to be broken later by someone "helpfully" widening the policy.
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
  const trainer = mk(),
    client = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const { data: cp } = await admin.from('profiles').select('id').eq('email', 'client@untapped.dev').single()

  await admin.from('tags').delete().eq('tenant_id', tenantId)

  // --- staff can build a segment ------------------------------------------------------
  const { data: tag, error: createErr } = await trainer
    .from('tags')
    .insert({ tenant_id: tenantId, name: 'Frederick' })
    .select('id')
    .single()
  ok('trainer CAN create a tag', !createErr && !!tag)

  const { error: assignErr } = await trainer
    .from('client_tags')
    .insert({ tenant_id: tenantId, client_id: cp.id, tag_id: tag.id })
  ok('trainer CAN tag a client', !assignErr)

  const { data: segment } = await trainer
    .from('client_tags')
    .select('client_id')
    .eq('tag_id', tag.id)
  ok('the segment reads back for the trainer', (segment ?? []).length === 1)

  // --- one "Frederick" per tenant, whatever the caps ----------------------------------
  const { error: dupeErr } = await trainer
    .from('tags')
    .insert({ tenant_id: tenantId, name: 'frederick' })
  ok('a case-variant duplicate is rejected (would split the mailing list)', !!dupeErr)

  const { error: blankErr } = await trainer
    .from('tags')
    .insert({ tenant_id: tenantId, name: '   ' })
  ok('a blank tag name is rejected', !!blankErr)

  // --- the client boundary: internal notes stay internal --------------------------------
  const { data: clientSeesTags } = await client.from('tags').select('id')
  ok('client CANNOT read tags at all', (clientSeesTags ?? []).length === 0)

  const { data: clientSeesOwn } = await client.from('client_tags').select('tag_id')
  ok("client CANNOT read even their OWN tag assignments", (clientSeesOwn ?? []).length === 0)

  const { error: clientWriteErr } = await client
    .from('tags')
    .insert({ tenant_id: tenantId, name: 'self-serve' })
  ok('client CANNOT create a tag', !!clientWriteErr)

  const { data: clientUntag } = await client
    .from('client_tags')
    .delete()
    .eq('tag_id', tag.id)
    .select('tag_id')
  ok('client CANNOT untag themselves', (clientUntag ?? []).length === 0)

  // --- cross-tenant -------------------------------------------------------------------
  const { data: other } = await admin
    .from('tenants')
    .insert({ name: 'Rival Fitness', slug: `rival-tags-${Date.now()}` })
    .select('id')
    .single()
  const { data: foreignTag } = await admin
    .from('tags')
    .insert({ tenant_id: other.id, name: 'Their Segment' })
    .select('id')
    .single()

  const { data: crossRead } = await trainer.from('tags').select('id').eq('id', foreignTag.id)
  ok("trainer CANNOT read another tenant's tags", (crossRead ?? []).length === 0)

  const { error: crossWriteErr } = await trainer
    .from('tags')
    .insert({ tenant_id: other.id, name: 'Injected' })
  ok("trainer CANNOT create a tag in another tenant", !!crossWriteErr)

  const { data: crossDelete } = await trainer
    .from('tags')
    .delete()
    .eq('id', foreignTag.id)
    .select('id')
  ok("trainer CANNOT delete another tenant's tag", (crossDelete ?? []).length === 0)

  // --- anonymous ----------------------------------------------------------------------
  const { data: anonRead } = await mk().from('tags').select('id')
  ok('anonymous cannot read tags', (anonRead ?? []).length === 0)

  // --- deleting a tag retires the segment, not the clients ------------------------------
  await trainer.from('tags').delete().eq('id', tag.id)
  const { data: orphans } = await admin.from('client_tags').select('tag_id').eq('tag_id', tag.id)
  ok('deleting a tag cascades its assignments away', (orphans ?? []).length === 0)
  const { data: clientStillThere } = await admin.from('profiles').select('id').eq('id', cp.id)
  ok('...and leaves the client itself untouched', (clientStillThere ?? []).length === 1)

  await admin.from('tenants').delete().eq('id', other.id)
  await admin.from('tags').delete().eq('tenant_id', tenantId)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
