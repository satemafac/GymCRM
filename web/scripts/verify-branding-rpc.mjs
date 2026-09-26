// The branding write boundary: who may set it, and what the database refuses.
//
// `branding` is a jsonb blob the whole signed-in app reads — `theme` decides how the product
// looks and `accent_color` is interpolated into a CSS custom property. That is why the write
// goes through set_tenant_branding rather than a column grant: a grant on the column would
// let a crafted request rewrite anything inside the object, not just the two keys a form is
// allowed to touch.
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
    .select('id, branding')
    .eq('slug', 'untapped-potential')
    .single()
  const tenantId = t.id

  const set = (db, args) =>
    db.rpc('set_tenant_branding', { _tenant: tenantId, _logo_url: null, _accent_color: null, ...args })
  const read = async () => (await admin.from('tenants').select('branding').eq('id', tenantId).single()).data.branding

  // ---- who may write -------------------------------------------------------
  const asClient = await set(client, { _accent_color: '#FF0000' })
  ok('a client CANNOT set branding', !!asClient.error)
  ok('refused as not allowed', /not allowed/i.test(asClient.error?.message ?? ''))

  const asTrainer = await set(trainer, { _accent_color: '#4FB584' })
  ok('a trainer CAN set branding', !asTrainer.error)
  ok('and it is stored', (await read()).accent_color === '#4FB584')

  // ---- the colour is validated in the DATABASE ------------------------------
  // Zod checks the form; this checks the boundary. A crafted POST skips the form entirely.
  for (const bad of ['red;}body{display:none', '#fff', 'rgb(0,0,0)', '#GGGGGG', 'javascript:x']) {
    const r = await set(trainer, { _accent_color: bad })
    ok(`the database refuses ${JSON.stringify(bad)}`, !!r.error)
  }
  ok('and a refused write changed nothing', (await read()).accent_color === '#4FB584')

  // ---- the logo must live in this workspace --------------------------------
  // Without this, a trainer could point their CLIENTS' app at any object key — or any host,
  // if the column ever held a URL rather than a key.
  const foreign = await set(trainer, { _logo_url: '00000000-0000-0000-0000-000000000000/logo' })
  ok('a logo key from another workspace is refused', !!foreign.error)

  const mine = await set(trainer, { _logo_url: `${tenantId}/logo`, _accent_color: '#4FB584' })
  ok('a key inside this workspace is accepted', !mine.error)
  ok('and stored', (await read()).logo_url === `${tenantId}/logo`)

  // ---- the rest of the blob survives ---------------------------------------
  // `theme` is not this form's business and must not be collateral damage.
  ok('theme is untouched by a branding write', (await read()).theme === 'dark')

  // ---- clearing -------------------------------------------------------------
  await set(trainer, { _logo_url: null, _accent_color: null })
  const cleared = await read()
  ok('both keys can be cleared', cleared.logo_url === null && cleared.accent_color === null)
  ok('and theme still survives that', cleared.theme === 'dark')

  // ---- the bucket ----------------------------------------------------------
  const { data: bucket } = await admin.storage.getBucket('branding')
  ok('the branding bucket exists', !!bucket)
  ok('it is public — a logo is meant to be seen', bucket?.public === true)
  ok('with a small cap', bucket?.file_size_limit === 524288)

  const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })
  const clientUp = await client.storage.from('branding').upload(`${tenantId}/logo`, png, { upsert: true })
  ok('a client CANNOT upload a logo', !!clientUp.error)

  const trainerUp = await trainer.storage
    .from('branding')
    .upload(`${tenantId}/logo`, png, { upsert: true, contentType: 'image/png' })
  ok('a trainer CAN upload a logo', !trainerUp.error)

  // ---- a fresh signup has NO accent (added 2026-09-26) ----------------------
  // The seed carried `accent_color: '#1e90ff'` from Phase 0 — dead data until the branding
  // screen started honouring it, at which point every locally-seeded workspace turned
  // dodgerblue. The seed was the symptom; what matters is the REAL signup path, which is
  // what production tenants come from. create_tenant with its default must read as the
  // product's own brand, or a new trainer's app is born a colour nobody chose.
  const fresh = await trainer.rpc('create_tenant', {
    _name: `Fresh Signup ${Date.now()}`,
    _slug: `fresh-signup-${Date.now()}`,
  })
  const freshId = fresh.data?.id ?? fresh.data
  const { data: freshRow } = await admin
    .from('tenants')
    .select('id, branding')
    .eq(freshId ? 'id' : 'slug', freshId ?? '')
    .maybeSingle()
  const born = freshRow?.branding ?? {}
  ok('a tenant made by the real signup path has no accent colour', !('accent_color' in born) || born.accent_color == null)
  ok('and no logo', !('logo_url' in born) || born.logo_url == null)
  if (freshRow?.id) {
    await admin.from('tenant_members').delete().eq('tenant_id', freshRow.id)
    await admin.from('tenants').delete().eq('id', freshRow.id)
  }

  await admin.storage.from('branding').remove([`${tenantId}/logo`])
  await admin.from('tenants').update({ branding: t.branding }).eq('id', tenantId)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
