// Proves the waiver boundary:
//   - acceptance is server-authored: waiver_acceptances has NO write policy, so neither a
//     client nor a trainer can insert, update or delete one directly
//   - accept_waiver() stamps the CURRENT version and the SERVER clock, not what a caller says
//   - accepting twice records one signature, not two
//   - editing the waiver text bumps the version, which is what re-prompts everyone
//   - the version cannot be written by app code, even by an owner naming the column
//   - a client cannot record an acceptance for someone else
//   - a client can read their own acceptance and their trainer's tenant waiver
//   - (2026-10-04) the version follows the agreement AS A CLIENT READS IT: changing a policy
//     number or business name the agreement quotes re-asks everyone; changing one it does not
//     quote, or an unrelated save (bio, branding), does not
//
// Asserted as the ROLE THE CODE ACTUALLY RUNS AS (the trainer's / client's own JWT), not the
// service role. A previous suite in this repo passed by reading back with admin over a
// feature that could never work for a real user.
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'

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

// The draft's SHAPE, not its wording. /waiver renders the trainer's text with
// `whitespace-pre-wrap`, so every newline in the template becomes a hard line break on the
// page — the draft originally shipped wrapped at ~90 characters for source readability and
// came out with ragged mid-sentence breaks on a phone. A heading gets its own line; a
// paragraph must be one line and wrap in the browser.
function checkTemplateShape() {
  // import.meta.dirname, not new URL(): this file shadows the global URL with its own
  // Supabase constant, so `new URL(...)` throws here.
  const src = readFileSync(`${import.meta.dirname}/../src/lib/waiver-template.ts`, 'utf8')
  const body = src.slice(
    src.indexOf('WAIVER_TEMPLATE = `') + 'WAIVER_TEMPLATE = `'.length,
    src.indexOf('`', src.indexOf('WAIVER_TEMPLATE = `') + 'WAIVER_TEMPLATE = `'.length),
  )
  const blocks = body.split('\n\n').filter((b) => b.trim())
  ok('the draft waiver has paragraphs to render', blocks.length >= 5)
  const overWrapped = blocks.filter((b) => b.trim().split('\n').length > 2)
  ok(
    'no draft paragraph is hard-wrapped (pre-wrap would freeze the breaks in)',
    overWrapped.length === 0,
  )
  ok('the draft covers session expiry', /expire/i.test(body))
  // Inverted on 2026-09-09. This used to assert the literal "90 days". Both policy numbers
  // are now interpolated from Policies, so a hardcoded one is the DEFECT: a trainer who sets
  // 120 days would have their clients agreeing to 90 while the app enforced 120. Guarding
  // the absence catches a well-meaning edit that writes the number back into the prose.
  ok('no policy number is hardcoded in the prose', !/\b\d+\s*(days|hours)\b/i.test(body))
  ok('expiry reads its number from Policies', body.includes('{{validity}}'))
  ok('cancellation reads its window from Policies', body.includes('{{cancelWindow}}'))
}

async function run() {
  checkTemplateShape()

  const client = mk(),
    trainer = mk()
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })

  // name, bio, policies and branding are captured so the agreement section below can change
  // them through the real paths and put every one back.
  const { data: t } = await admin
    .from('tenants')
    .select('id, waiver_version, name, bio, policies, branding')
    .eq('slug', 'untapped-potential')
    .single()
  const tenantId = t.id
  const { data: cp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'client@untapped.dev')
    .single()
  const { data: tp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'trainer@untapped.dev')
    .single()

  await admin.from('waiver_acceptances').delete().eq('tenant_id', tenantId)

  // --- the version is derived, never written -----------------------------------
  const before = t.waiver_version
  await trainer.from('tenants').update({ waiver_text: 'Version one of the waiver.' }).eq('id', tenantId)
  const { data: v1 } = await admin.from('tenants').select('waiver_version, waiver_text').eq('id', tenantId).single()
  ok('editing the waiver text bumps the version', v1.waiver_version === before + 1)

  // Saving the SAME text again must not bump — otherwise every unrelated business-profile
  // save would re-prompt the whole roster.
  await trainer
    .from('tenants')
    .update({ name: 'Untapped Potential', waiver_text: 'Version one of the waiver.' })
    .eq('id', tenantId)
  const { data: same } = await admin.from('tenants').select('waiver_version').eq('id', tenantId).single()
  ok('re-saving identical text does NOT bump the version', same.waiver_version === v1.waiver_version)

  // An owner naming waiver_version explicitly must not move it: the column is outside the
  // column-scoped grant AND pinned by the trigger.
  await trainer.from('tenants').update({ waiver_version: 999 }).eq('id', tenantId)
  const { data: forged } = await admin.from('tenants').select('waiver_version').eq('id', tenantId).single()
  ok('an owner CANNOT set waiver_version directly', forged.waiver_version === v1.waiver_version)

  const version = forged.waiver_version

  // --- acceptances are append-only, server-authored -----------------------------
  const { error: clientInsert } = await client.from('waiver_acceptances').insert({
    tenant_id: tenantId,
    client_id: cp.id,
    waiver_version: version,
  })
  ok('a client CANNOT insert their own acceptance directly', !!clientInsert)

  const { error: staffInsert } = await trainer.from('waiver_acceptances').insert({
    tenant_id: tenantId,
    client_id: cp.id,
    waiver_version: version,
  })
  ok('even a trainer CANNOT insert an acceptance directly', !!staffInsert)

  // --- the RPC is the only door -------------------------------------------------
  const { error: acceptErr } = await client.rpc('accept_waiver', { _tenant: tenantId })
  ok('accept_waiver succeeds for a client of the tenant', !acceptErr)

  const { data: rows } = await client
    .from('waiver_acceptances')
    .select('waiver_version, accepted_at, client_id')
    .eq('tenant_id', tenantId)
  ok('the client can read their own acceptance', rows?.length === 1)
  ok('it records the version in force, not one the caller chose', rows?.[0]?.waiver_version === version)
  ok('it records a server timestamp', !!rows?.[0]?.accepted_at)

  // Double-tap must not read as two signatures.
  await client.rpc('accept_waiver', { _tenant: tenantId })
  const { count: dupCount } = await admin
    .from('waiver_acceptances')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('client_id', cp.id)
  ok('accepting twice at the same version records ONE signature', dupCount === 1)

  // --- an edit re-prompts -------------------------------------------------------
  await trainer.from('tenants').update({ waiver_text: 'Version two. Credits expire after 90 days.' }).eq('id', tenantId)
  const { data: v2 } = await admin.from('tenants').select('waiver_version').eq('id', tenantId).single()
  ok('an amended waiver is a new version', v2.waiver_version === version + 1)

  // This is exactly the gate's query, run as the client.
  const { data: current } = await client
    .from('waiver_acceptances')
    .select('waiver_version')
    .eq('tenant_id', tenantId)
    .eq('client_id', cp.id)
    .gte('waiver_version', v2.waiver_version)
    .limit(1)
  ok('the old acceptance does NOT satisfy the new version (client is re-prompted)', (current?.length ?? 0) === 0)

  await client.rpc('accept_waiver', { _tenant: tenantId })
  const { data: after } = await client
    .from('waiver_acceptances')
    .select('waiver_version')
    .eq('tenant_id', tenantId)
    .eq('client_id', cp.id)
    .gte('waiver_version', v2.waiver_version)
    .limit(1)
  ok('re-accepting satisfies the new version', (after?.length ?? 0) === 1)

  // --- you can only sign for yourself -------------------------------------------
  // accept_waiver takes no client id at all — it uses current_profile_id(). Prove the
  // trainer's own call landed on the trainer, not on anyone they named.
  await trainer.rpc('accept_waiver', { _tenant: tenantId })
  const { data: mine } = await admin
    .from('waiver_acceptances')
    .select('client_id')
    .eq('tenant_id', tenantId)
    .eq('client_id', tp.id)
  ok('a caller can only ever sign as themselves', mine?.length === 1)

  // --- nobody can rewrite or erase a signature ----------------------------------
  const { data: upd } = await client
    .from('waiver_acceptances')
    .update({ waiver_version: 0 })
    .eq('client_id', cp.id)
    .select('id')
  ok('a client CANNOT downgrade their recorded version', (upd?.length ?? 0) === 0)

  const { data: del } = await trainer
    .from('waiver_acceptances')
    .delete()
    .eq('client_id', cp.id)
    .select('id')
  ok('a trainer CANNOT delete a signature', (del?.length ?? 0) === 0)

  // --- reading the waiver itself -------------------------------------------------
  const { data: seen } = await client
    .from('tenants')
    .select('waiver_text, waiver_version')
    .eq('id', tenantId)
    .maybeSingle()
  ok('a client can read the waiver they are being asked to sign', !!seen?.waiver_text)

  const anon = mk()
  const { data: anonSeen } = await anon.from('tenants').select('waiver_text').eq('id', tenantId)
  ok('anon cannot read the tenant waiver', (anonSeen?.length ?? 0) === 0)

  // --- the agreement tracks Policies (20261004000001) ----------------------------
  // Before 2026-10-04 the draft's numbers were filled in when it was offered and saved as
  // literal text, so changing Policies afterwards re-asked nobody and left every agreement
  // quoting the old number. Now the agreement is stored with placeholders, rendered on read,
  // and the version follows the agreement AS A CLIENT READS IT. Every change below goes
  // through the path the app uses — the trainer's own update, set_tenant_policies,
  // set_tenant_branding — and every re-ask is checked with the client's own gate query.
  const readVersion = async () =>
    (await admin.from('tenants').select('waiver_version').eq('id', tenantId).single()).data.waiver_version
  const isCurrent = async () => {
    const { data } = await client
      .from('waiver_acceptances')
      .select('waiver_version')
      .eq('tenant_id', tenantId)
      .eq('client_id', cp.id)
      .gte('waiver_version', await readVersion())
      .limit(1)
    return (data?.length ?? 0) > 0
  }
  const setPolicies = (h, d) =>
    trainer.rpc('set_tenant_policies', {
      _tenant: tenantId,
      _cancellation_window_hours: h,
      _credit_validity_days: d,
    })
  const LINKED =
    'Cancel more than {{cancelWindow}} before a session. Sessions expire {{validity}} after purchase. I release {{business}} from liability.'

  await setPolicies(24, 90)
  await trainer.from('tenants').update({ waiver_text: LINKED }).eq('id', tenantId)
  await client.rpc('accept_waiver', { _tenant: tenantId })
  ok('the client has agreed to an agreement that quotes Policies', await isCurrent())

  let v = await readVersion()
  const { error: polErr } = await setPolicies(12, 90)
  ok('the trainer can change the cancellation window', !polErr)
  ok('changing a QUOTED cancellation window is a new version', (await readVersion()) === v + 1)
  ok('…and the client is asked to agree again', !(await isCurrent()))

  await client.rpc('accept_waiver', { _tenant: tenantId })
  v = await readVersion()
  await setPolicies(12, 90)
  ok('re-saving the same numbers does NOT re-ask anyone', (await readVersion()) === v)

  await setPolicies(12, 60)
  ok('changing a QUOTED session expiry is a new version', (await readVersion()) === v + 1)
  ok('…and the client is asked to agree again', !(await isCurrent()))

  v = await readVersion()
  await trainer.from('tenants').update({ name: `${t.name} Performance` }).eq('id', tenantId)
  ok('renaming a business the agreement quotes is a new version', (await readVersion()) === v + 1)
  await trainer.from('tenants').update({ name: t.name }).eq('id', tenantId)

  v = await readVersion()
  await trainer.from('tenants').update({ bio: 'A bio written by verify:waiver.' }).eq('id', tenantId)
  ok('an unrelated save (bio) does NOT re-ask anyone', (await readVersion()) === v)

  const { error: brandErr } = await trainer.rpc('set_tenant_branding', {
    _tenant: tenantId,
    _logo_url: null,
    _accent_color: '#22C55E',
  })
  ok('the trainer can save branding', !brandErr)
  ok('a branding save does NOT re-ask anyone', (await readVersion()) === v)

  // Writing a number out in full while it equals the value in force: same reading, so no
  // one's terms changed. This is also what the migration's linking step relies on.
  await trainer
    .from('tenants')
    .update({ waiver_text: LINKED.replace('{{cancelWindow}}', '12 hours') })
    .eq('id', tenantId)
  ok('spelling out a quoted number that matches does NOT re-ask anyone', (await readVersion()) === v)

  // The window is now literal text, so it no longer follows Policies — and changing it must not
  // re-ask anyone over an agreement that reads exactly as before.
  await setPolicies(48, 60)
  ok('changing a number the agreement does NOT quote does not re-ask anyone', (await readVersion()) === v)

  // A missing key and its default read the same. Without this, the first save of the Policies
  // form on an old tenant (blob without the key) would re-ask the whole roster for nothing.
  await trainer.from('tenants').update({ waiver_text: LINKED }).eq('id', tenantId)
  await admin.from('tenants').update({ policies: {} }).eq('id', tenantId)
  v = await readVersion()
  await setPolicies(24, 90)
  ok('saving the defaults over a blank policy blob does NOT re-ask anyone', (await readVersion()) === v)

  // The helper is internal: only the trigger may call it.
  const { error: helperErr } = await trainer.rpc('_agreement_as_read', {
    _text: '{{validity}}',
    _name: 'x',
    _policies: {},
  })
  ok('the renderer the trigger uses is not callable by app users', !!helperErr)

  // Leave the tenant as we found it.
  await admin.from('waiver_acceptances').delete().eq('tenant_id', tenantId)
  await admin
    .from('tenants')
    .update({ waiver_text: null, name: t.name, bio: t.bio, policies: t.policies, branding: t.branding })
    .eq('id', tenantId)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
