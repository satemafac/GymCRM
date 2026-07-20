// Proves the avatar + business boundary:
//   - a member uploads/reads/deletes only their OWN avatar; a guardian, their dependent's
//   - staff read any tenant member's avatar (for the client screen)
//   - nobody reads or overwrites another client's avatar
//   - the avatar bucket is private
//   - a trainer edits their own business name/bio; a client cannot; the column grant
//     blocks touching slug/branding
import { createClient } from '@supabase/supabase-js'

const URL = 'http://127.0.0.1:54321'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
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
  const trainer = mk()
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin
    .from('tenants')
    .select('id, slug')
    .eq('slug', 'untapped-potential')
    .single()
  const tenantId = t.id
  const { data: cp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'client@untapped.dev')
    .single()

  const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
  const bucket = (db) => db.storage.from('avatars')

  // --- avatars: own vs others ----------------------------------------------
  await admin.from('profiles').delete().eq('full_name', 'Avatar Kid')
  await admin.from('profiles').delete().eq('full_name', 'Avatar Stranger')
  const { data: stranger, error: strangerErr } = await admin
    .from('profiles')
    .insert({ full_name: 'Avatar Stranger' })
    .select('id')
    .single()
  if (strangerErr) throw strangerErr

  const myPath = `${tenantId}/${cp.id}/avatar`
  const strangerPath = `${tenantId}/${stranger.id}/avatar`

  ok(
    'client uploads their own avatar',
    !(await bucket(client).upload(myPath, png, { upsert: true, contentType: 'image/png' })).error,
  )
  ok(
    "client CANNOT upload to another member's avatar path",
    !!(await bucket(client).upload(strangerPath, png, { upsert: true, contentType: 'image/png' }))
      .error,
  )
  ok('client downloads their own avatar', !(await bucket(client).download(myPath)).error)
  ok("trainer CAN read a client's avatar", !(await bucket(trainer).download(myPath)).error)

  await bucket(admin).upload(strangerPath, png, { upsert: true, contentType: 'image/png' })
  ok(
    "client CANNOT download another member's avatar",
    !!(await bucket(client).download(strangerPath)).error,
  )
  ok(
    "client CANNOT overwrite another member's avatar",
    !!(await bucket(client).upload(strangerPath, png, { upsert: true, contentType: 'image/png' }))
      .error,
  )

  const publicTry = await fetch(`${URL}/storage/v1/object/public/avatars/${myPath}`)
  ok('avatar bucket is NOT publicly readable', !publicTry.ok)

  // Guardian uploads for a dependent.
  const { data: kid } = await client.rpc('add_dependent', {
    _tenant: tenantId,
    _full_name: 'Avatar Kid',
  })
  ok(
    'guardian CAN upload their dependent avatar',
    !(await bucket(client).upload(`${tenantId}/${kid}/avatar`, png, {
      upsert: true,
      contentType: 'image/png',
    })).error,
  )

  // --- business: edit name/bio ---------------------------------------------
  const { data: edited } = await trainer
    .from('tenants')
    .update({ name: 'Untapped Potential Performance', bio: 'Strength coaching in Frederick, MD.' })
    .eq('id', tenantId)
    .select('name, bio')
  ok(
    'trainer edits business name + bio',
    (edited ?? [])[0]?.bio === 'Strength coaching in Frederick, MD.',
  )

  const { data: clientEdit } = await client
    .from('tenants')
    .update({ name: 'Hacked Gym' })
    .eq('id', tenantId)
    .select('id')
  ok('client CANNOT edit the business', (clientEdit ?? []).length === 0)

  // The column grant is (name, bio) only — touching slug must be refused even for the owner.
  const { error: slugErr } = await trainer
    .from('tenants')
    .update({ slug: 'stolen-slug' })
    .eq('id', tenantId)
  ok('even the owner CANNOT change slug (column-scoped grant)', !!slugErr)

  const { data: stillSlug } = await admin.from('tenants').select('slug').eq('id', tenantId).single()
  ok('slug is unchanged', stillSlug.slug === 'untapped-potential')

  // cleanup
  await bucket(admin).remove([myPath, strangerPath, `${tenantId}/${kid}/avatar`])
  await admin.from('profiles').delete().eq('id', stranger.id)
  await admin.from('profiles').delete().eq('id', kid)
  await admin.from('tenants').update({ bio: null }).eq('id', tenantId)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
