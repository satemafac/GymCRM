// Program sales: the storefront boundary.
//
// This is the app's first table anyone on the internet can read, so the assertions that matter
// most are the negative ones — an UNPUBLISHED program is a draft, and a draft reachable by
// guessing its URL would leak pricing and copy the trainer hasn't decided on yet.
//
// Also asserts the webhook idempotency key. Stripe retries deliveries; a replay that created a
// second account or a second grant would be the worst bug this feature could have.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const URL = 'http://127.0.0.1:54321'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const mk = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0, fail = 0
const ok = (l, c) => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`) }

async function run() {
  const trainer = mk(), client = mk(), anon = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const { data: cp } = await admin
    .from('profiles').select('id').eq('email', 'client@untapped.dev').single()
  // This suite is about the products sold before calendar programs ('fixed'). Clearing only
  // those leaves a calendar program someone built locally alone (verify:program-calendar owns
  // those, and cleans up after itself).
  await admin.from('program_purchases').delete().eq('tenant_id', tenantId)
  await admin.from('programs').delete().eq('tenant_id', tenantId).eq('kind', 'fixed')

  // --- the storefront must reach a visitor with no session -------------------------------
  // Static, because the route guard runs in middleware and no DB suite can reach it. Without
  // this entry every buyer is bounced to /login and a public shop front is not public.
  const guard = readFileSync('src/lib/supabase/middleware.ts', 'utf8')
  const prefixes = guard.match(/const PUBLIC_PREFIXES = \[(.*?)\]/s)?.[1] ?? ''
  ok('/p bypasses the login guard (the storefront is public)', prefixes.includes("'/p'"))

  // --- staff author a product -------------------------------------------------------------
  const { data: draft, error: draftErr } = await trainer
    .from('programs')
    .insert({ tenant_id: tenantId, slug: '12-week-shred', title: '12 Week Shred', price_cents: 4900 })
    .select('id, is_published')
    .single()
  ok('trainer CAN create a program', !draftErr && !!draft)
  ok('a new program is UNPUBLISHED by default', draft.is_published === false)

  // --- the storefront boundary --------------------------------------------------------------
  const { data: anonDraft } = await anon.from('programs').select('id').eq('id', draft.id)
  ok('anon CANNOT read an unpublished program', (anonDraft ?? []).length === 0)

  const { data: clientDraft } = await client.from('programs').select('id').eq('id', draft.id)
  ok('a signed-in non-member CANNOT read an unpublished program', (clientDraft ?? []).length === 0)

  await trainer.from('programs').update({ is_published: true }).eq('id', draft.id)

  const { data: anonLive } = await anon.from('programs').select('id, title, price_cents').eq('id', draft.id)
  ok('anon CAN read a PUBLISHED program (this is the storefront)', (anonLive ?? []).length === 1)
  ok('...and gets the price, which is the point of a shop window', anonLive[0].price_cents === 4900)

  const { error: anonWrite } = await anon
    .from('programs')
    .insert({ tenant_id: tenantId, slug: 'free-stuff', title: 'Free', price_cents: 1 })
  ok('anon CANNOT create a program', !!anonWrite)

  const { data: anonEdit } = await anon
    .from('programs').update({ price_cents: 1 }).eq('id', draft.id).select('id')
  ok('anon CANNOT change the price', (anonEdit ?? []).length === 0)

  // --- constraints that keep a storefront honest ---------------------------------------------
  const { error: dupeErr } = await trainer
    .from('programs')
    .insert({ tenant_id: tenantId, slug: '12-WEEK-SHRED', title: 'Dupe', price_cents: 100 })
  ok('a case-variant slug is rejected (same public URL)', !!dupeErr)

  const { error: slugErr } = await trainer
    .from('programs')
    .insert({ tenant_id: tenantId, slug: 'Not A Slug!', title: 'Bad', price_cents: 100 })
  ok('a slug with spaces/caps is rejected', !!slugErr)

  const { error: freeErr } = await trainer
    .from('programs')
    .insert({ tenant_id: tenantId, slug: 'freebie', title: 'Free', price_cents: 0 })
  ok('a zero-price program is rejected (a giveaway is not a sale)', !!freeErr)

  // --- the storefront RPC: the read the public page actually makes ------------------------
  // Direct table reads are not enough. The page also resolves the tenant slug, and `tenants`
  // is not readable by anon — which 404'd every storefront until this function existed.
  const { data: rpcLive } = await anon.rpc('public_program', {
    _tenant_slug: 'untapped-potential', _program_slug: '12-week-shred',
  })
  ok('anon RPC returns a published program', (rpcLive ?? []).length === 1)
  ok('...including the studio name, which anon CANNOT read from tenants',
     rpcLive?.[0]?.tenant_name === 'Untapped Potential Performance')

  const { data: tenantsDirect } = await anon.from('tenants').select('id')
  ok('anon still CANNOT read the tenants table directly', (tenantsDirect ?? []).length === 0)

  await trainer.from('programs').update({ is_published: false }).eq('id', draft.id)
  const { data: rpcDraft } = await anon.rpc('public_program', {
    _tenant_slug: 'untapped-potential', _program_slug: '12-week-shred',
  })
  ok('the RPC hides an UNPUBLISHED program (is_published is the gate)', (rpcDraft ?? []).length === 0)
  await trainer.from('programs').update({ is_published: true }).eq('id', draft.id)

  // --- purchases ------------------------------------------------------------------------------
  const { error: buyErr } = await admin.from('program_purchases').insert({
    tenant_id: tenantId, program_id: draft.id, buyer_email: 'stranger@example.com',
    amount_cents: 4900, stripe_session_id: 'cs_test_replay_1',
  })
  ok('the server can record a purchase', !buyErr)

  // The one that protects against double-provisioning on a Stripe retry.
  const { error: replayErr } = await admin.from('program_purchases').insert({
    tenant_id: tenantId, program_id: draft.id, buyer_email: 'stranger@example.com',
    amount_cents: 4900, stripe_session_id: 'cs_test_replay_1',
  })
  ok('a replayed Stripe session is rejected (idempotency key)', !!replayErr)

  const { data: anonBuys } = await anon.from('program_purchases').select('buyer_email')
  ok('anon CANNOT read purchases', (anonBuys ?? []).length === 0)

  const { data: clientBuys } = await client.from('program_purchases').select('buyer_email')
  // At this point the sale belongs to nobody, so a client sees nothing. Their access to their
  // OWN purchase is asserted further down, once one is attached to them.
  ok("client CANNOT read a purchase that isn't theirs", (clientBuys ?? []).length === 0)

  const { data: staffBuys } = await trainer.from('program_purchases').select('buyer_email')
  ok('trainer CAN read their own sales', (staffBuys ?? []).length === 1)

  const { error: forgeBuy } = await trainer.from('program_purchases').insert({
    tenant_id: tenantId, program_id: draft.id, buyer_email: 'forged@example.com',
    amount_cents: 1, stripe_session_id: 'cs_forged',
  })
  ok('trainer CANNOT fabricate a purchase (server-authored only)', !!forgeBuy)

  // A sold program must not vanish out from under its receipt.
  const { error: delErr } = await admin.from('programs').delete().eq('id', draft.id)
  ok('a purchased program CANNOT be deleted (receipt integrity)', !!delErr)

  // --- what the buyer actually receives ------------------------------------------------------
  const { data: tpl } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: 'Shred Day 1' })
    .select('id').single()

  const { error: attachErr } = await trainer
    .from('program_templates')
    .insert({ tenant_id: tenantId, program_id: draft.id, template_id: tpl.id })
  ok('trainer CAN attach a workout to a program', !attachErr)

  const { data: clientSeesContents } = await client.from('program_templates').select('template_id')
  ok('a client CANNOT read the programme\'s contents table (they get assignments instead)',
     (clientSeesContents ?? []).length === 0)

  const { data: anonContents } = await mk().from('program_templates').select('template_id')
  ok('anon CANNOT read programme contents', (anonContents ?? []).length === 0)

  // Cross-tenant: a foreign template must not be attachable to a local programme, or a buyer
  // would be handed someone else's workout.
  const { data: rival } = await admin
    .from('tenants').insert({ name: 'Rival2', slug: `rival-tpl-${Date.now()}` }).select('id').single()
  const { data: foreignTpl } = await admin
    .from('workout_templates').insert({ tenant_id: rival.id, name: 'Theirs' }).select('id').single()
  const { error: crossAttach } = await trainer
    .from('program_templates')
    .insert({ tenant_id: rival.id, program_id: draft.id, template_id: foreignTpl.id })
  ok("trainer CANNOT attach a workout under another tenant's id", !!crossAttach)
  await admin.from('tenants').delete().eq('id', rival.id)

  // --- the buyer must be able to OPEN what they paid for -----------------------------------
  // The original design said a receipt is proof enough and made purchases staff-only. That is
  // right for a receipt and wrong for a product the buyer opens in the app: the first real
  // customer paid, got an account, and found nothing in it.
  await admin.from('program_purchases').update({ client_id: cp.id }).eq('stripe_session_id','cs_test_replay_1')

  const { data: mine } = await client.from('program_purchases').select('id').eq('client_id', cp.id)
  ok('a buyer CAN see their own purchase', (mine ?? []).length === 1)

  const { data: theirs } = await client
    .from('program_purchases').select('id').neq('client_id', cp.id)
  ok("a buyer CANNOT see anyone else's purchases", (theirs ?? []).length === 0)

  // Retiring a product must not repossess it. programs_public_select is gated on is_published;
  // programs_purchased_select deliberately is not.
  await trainer.from('programs').update({ is_published: false }).eq('id', draft.id)
  const { data: stillReadable } = await client.from('programs').select('title').eq('id', draft.id)
  ok('a buyer can still read a programme after it is UNPUBLISHED', (stillReadable ?? []).length === 1)

  const { data: strangerSees } = await mk().from('programs').select('id').eq('id', draft.id)
  ok('...while an anonymous visitor still cannot', (strangerSees ?? []).length === 0)
  await trainer.from('programs').update({ is_published: true }).eq('id', draft.id)

  // --- the buyer's workouts are traceable to the programme ---------------------------------
  // Without provenance the card can only say "look in the Workouts tab"; the buyer cannot tell
  // which workouts they paid for.
  const { data: asg } = await admin
    .from('workout_assignments')
    .insert({
      tenant_id: tenantId, client_id: cp.id, template_id: tpl.id,
      title: 'Shred Day 1', program_id: draft.id,
    })
    .select('id, program_id').single()
  ok('an assignment can record the programme it came from', asg.program_id === draft.id)

  const { data: mineWorkouts } = await client
    .from('workout_assignments').select('id, program_id').eq('program_id', draft.id)
  ok('the buyer CAN read their programme workouts', (mineWorkouts ?? []).length === 1)

  // Retiring a programme must not delete the workouts people bought — only forget the link.
  await admin.from('program_templates').delete().eq('program_id', draft.id)
  await admin.from('program_purchases').delete().eq('program_id', draft.id)
  await admin.from('programs').delete().eq('id', draft.id)
  const { data: survived } = await admin
    .from('workout_assignments').select('id, program_id').eq('id', asg.id)
  ok('deleting a programme KEEPS the bought workout (program_id set null)',
     (survived ?? []).length === 1 && survived[0].program_id === null)

  // Re-create for the remaining cross-tenant assertions below.
  const { data: draft2 } = await trainer
    .from('programs')
    .insert({ tenant_id: tenantId, slug: '12-week-shred', title: '12 Week Shred', price_cents: 4900, is_published: true })
    .select('id').single()
  draft.id = draft2.id
  // ...and the sale the revoke assertions below operate on.
  await admin.from('program_purchases').insert({
    tenant_id: tenantId, program_id: draft.id, client_id: cp.id,
    buyer_email: 'stranger@example.com', amount_cents: 4900,
    stripe_session_id: 'cs_test_replay_1',
  })

  // --- revoke safety: only accounts THIS system created ------------------------------------
  // The guard that stops a typo in one purchase deleting a real client's login. An existing
  // client who buys a programme is linked, not created, and must never be revocable.
  const { data: sale } = await admin
    .from('program_purchases').select('created_account').eq('stripe_session_id','cs_test_replay_1').single()
  ok('a recorded sale defaults to created_account = false (conservative)', sale.created_account === false)

  await admin.from('program_purchases').update({ created_account: true }).eq('stripe_session_id','cs_test_replay_1')
  const { data: nowOurs } = await admin
    .from('program_purchases').select('created_account').eq('stripe_session_id','cs_test_replay_1').single()
  ok('provisioning can mark a sale as one whose account we created', nowOurs.created_account === true)

  const { data: staffSees } = await trainer
    .from('program_purchases').select('created_account, buyer_email').eq('tenant_id', tenantId)
  ok('trainer CAN see which sales are revocable', staffSees?.[0]?.created_account === true)

  // The client can see their OWN sale (asserted above) — what they must never get is the
  // trainer's book: other buyers, their emails, and what they paid.
  const { data: clientSees } = await client.from('program_purchases').select('client_id')
  ok(
    "client sees ONLY their own sale, never the trainer's whole book",
    (clientSees ?? []).length === 1 && clientSees[0].client_id === cp.id,
  )

  // --- cross-tenant ------------------------------------------------------------------------------
  const { data: other } = await admin
    .from('tenants').insert({ name: 'Rival', slug: `rival-prog-${Date.now()}` }).select('id').single()
  const { data: foreign } = await admin
    .from('programs')
    .insert({ tenant_id: other.id, slug: 'their-plan', title: 'Theirs', price_cents: 9900, is_published: true })
    .select('id').single()

  const { data: crossEdit } = await trainer
    .from('programs').update({ price_cents: 1 }).eq('id', foreign.id).select('id')
  ok("trainer CANNOT edit another tenant's program", (crossEdit ?? []).length === 0)

  const { error: crossCreate } = await trainer
    .from('programs').insert({ tenant_id: other.id, slug: 'injected', title: 'X', price_cents: 100 })
  ok("trainer CANNOT create a program in another tenant", !!crossCreate)

  // Published is published — the storefront is global by design, not a leak.
  const { data: anonForeign } = await anon.from('programs').select('id').eq('id', foreign.id)
  ok("anon CAN read another tenant's PUBLISHED program (every storefront is public)", (anonForeign ?? []).length === 1)

  await admin.from('tenants').delete().eq('id', other.id)
  await admin.from('program_purchases').delete().eq('tenant_id', tenantId)
  await admin.from('programs').delete().eq('tenant_id', tenantId).eq('kind', 'fixed')
  // The buyer's workout and the workout it came from. Until 2026-10-12 neither was removed, so
  // every run left a "Shred Day 1" in the library and another undated one on the test client.
  await admin.from('workout_assignments').delete().eq('id', asg.id)
  await admin.from('workout_template_items').delete().eq('template_id', tpl.id)
  await admin.from('workout_templates').delete().eq('id', tpl.id)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => { console.error('FATAL', e); process.exit(2) })
