// Mass email boundaries: who may read the list, and who may change who is on it.
//
// The load-bearing assertion is that NOBODY with a login can flip an opt-out — not the client,
// and above all not the trainer. An opt-out a trainer can undo is not an opt-out. It is
// enforced by the absence of any write policy rather than by application code remembering,
// so this suite asserts the absence directly, as the real roles.
import { readFileSync } from 'node:fs'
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

  await admin.from('email_campaigns').delete().eq('tenant_id', tenantId)
  await admin.from('email_recipients').delete().eq('tenant_id', tenantId)

  // --- the unsubscribe link must reach an unauthenticated visitor -------------------------
  // A static check, because the route guard runs in middleware and no DB suite can reach it.
  // Without this entry every recipient clicking Unsubscribe is bounced to /login and the
  // opt-out is theoretical — which is what the guard did until /unsubscribe was allowlisted.
  const guard = readFileSync('src/lib/supabase/middleware.ts', 'utf8')
  const prefixes = guard.match(/const PUBLIC_PREFIXES = \[(.*?)\]/s)?.[1] ?? ''
  ok("/unsubscribe bypasses the login guard", prefixes.includes("'/unsubscribe'"))

  // --- the token ------------------------------------------------------------------------
  const { data: rec, error: recErr } = await admin
    .from('email_recipients')
    .insert({ tenant_id: tenantId, profile_id: cp.id })
    .select('token, opted_out_at')
    .single()
  ok('a recipient row is created with a token', !recErr && !!rec?.token)
  ok('the token is long enough to be unguessable (32 bytes hex)', (rec?.token ?? '').length === 64)
  ok('a new recipient starts subscribed', rec?.opted_out_at === null)

  const { data: second } = await admin
    .from('email_recipients')
    .insert({
      tenant_id: tenantId,
      profile_id: (await admin.from('profiles').select('id').eq('email', 'trainer@untapped.dev').single())
        .data.id,
    })
    .select('token')
    .single()
  ok('tokens differ between recipients', second.token !== rec.token)

  // --- who can read the list ---------------------------------------------------------------
  const { data: staffRead } = await trainer.from('email_recipients').select('profile_id')
  ok('trainer CAN read the subscription list', (staffRead ?? []).length >= 1)

  const { data: clientRead } = await client.from('email_recipients').select('profile_id')
  ok('client CANNOT read the subscription list', (clientRead ?? []).length === 0)

  const { data: anonRead } = await mk().from('email_recipients').select('profile_id')
  ok('anonymous CANNOT read the subscription list', (anonRead ?? []).length === 0)

  // --- nobody with a login may write it -----------------------------------------------------
  const { error: trainerInsert } = await trainer
    .from('email_recipients')
    .insert({ tenant_id: tenantId, profile_id: cp.id })
  ok('trainer CANNOT add someone to the list directly', !!trainerInsert)

  // The one that matters. Opt the client out, then have the trainer try to undo it.
  await admin
    .from('email_recipients')
    .update({ opted_out_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('profile_id', cp.id)

  const { data: unOptOut } = await trainer
    .from('email_recipients')
    .update({ opted_out_at: null })
    .eq('tenant_id', tenantId)
    .eq('profile_id', cp.id)
    .select('profile_id')
  ok('trainer CANNOT resubscribe someone who opted out', (unOptOut ?? []).length === 0)

  const { data: stillOut } = await admin
    .from('email_recipients')
    .select('opted_out_at')
    .eq('tenant_id', tenantId)
    .eq('profile_id', cp.id)
    .single()
  ok('...and the opt-out survived the attempt', stillOut.opted_out_at !== null)

  const { data: trainerDelete } = await trainer
    .from('email_recipients')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('profile_id', cp.id)
    .select('profile_id')
  ok('trainer CANNOT delete an opt-out row to clear it', (trainerDelete ?? []).length === 0)

  // --- campaigns ----------------------------------------------------------------------------
  const { error: campErr } = await admin.from('email_campaigns').insert({
    tenant_id: tenantId,
    segment_name: 'Frederick',
    subject: 'Schedule change',
    body: 'Studio opens an hour later on Monday.',
    sent_count: 4,
  })
  ok('the server can record a campaign', !campErr)

  const { data: staffCamp } = await trainer.from('email_campaigns').select('subject')
  ok('trainer CAN read their send history', (staffCamp ?? []).length === 1)

  const { data: clientCamp } = await client.from('email_campaigns').select('subject')
  ok('client CANNOT read the send history', (clientCamp ?? []).length === 0)

  const { error: forgeCamp } = await trainer.from('email_campaigns').insert({
    tenant_id: tenantId,
    segment_name: 'Forged',
    subject: 'Forged',
    body: 'Forged',
  })
  ok('trainer CANNOT fabricate a campaign record (server-authored only)', !!forgeCamp)

  const { error: blankSubject } = await admin.from('email_campaigns').insert({
    tenant_id: tenantId,
    segment_name: 'x',
    subject: '   ',
    body: 'body',
  })
  ok('a blank subject is rejected', !!blankSubject)

  // --- cross-tenant --------------------------------------------------------------------------
  const { data: other } = await admin
    .from('tenants')
    .insert({ name: 'Rival Fitness', slug: `rival-mail-${Date.now()}` })
    .select('id')
    .single()
  const { data: foreign } = await admin
    .from('email_recipients')
    .insert({ tenant_id: other.id, profile_id: cp.id })
    .select('token')
    .single()
  ok('the same person gets a DIFFERENT token per tenant', foreign.token !== rec.token)

  const { data: crossRead } = await trainer
    .from('email_recipients')
    .select('profile_id')
    .eq('tenant_id', other.id)
  ok("trainer CANNOT read another tenant's list", (crossRead ?? []).length === 0)

  await admin.from('tenants').delete().eq('id', other.id)
  await admin.from('email_campaigns').delete().eq('tenant_id', tenantId)
  await admin.from('email_recipients').delete().eq('tenant_id', tenantId)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
