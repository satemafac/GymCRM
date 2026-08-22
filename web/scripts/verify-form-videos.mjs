// Proves the form-check video boundary — the app's first browser-direct upload.
//
// The upload no longer passes through a server action (video clears the 3 MB body cap), so
// the ONLY thing standing between a client and another client's footage is the storage
// policy on the path segments and the RLS on form_videos. Both are asserted here directly.
//
//   - a client uploads to their own <tenant>/<client>/… path and nowhere else
//   - a client cannot download another client's video; the trainer can
//   - the bucket is not publicly readable, and reads are signed
//   - a client cannot hang a video off someone else's workout
//   - a client cannot mark their own video 'reviewed' (which would clear it from the queue
//     unread); only staff can
//   - a trainer cannot delete a client's video; the client can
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

const bucket = (db) => db.storage.from('form-videos')
// Four bytes is enough: the policies key off the path, not the payload.
const clip = () => new Blob([new Uint8Array([0, 0, 0, 32])], { type: 'video/mp4' })

async function run() {
  const client = mk(),
    trainer = mk()
  await client.auth.signInWithPassword({ email: 'client@untapped.dev', password: 'devpassword123' })
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })

  const { data: t } = await admin
    .from('tenants')
    .select('id')
    .eq('slug', 'untapped-potential')
    .single()
  const tenantId = t.id
  const { data: cp } = await admin
    .from('profiles')
    .select('id')
    .eq('email', 'client@untapped.dev')
    .single()

  await admin.from('form_videos').delete().eq('tenant_id', tenantId)
  await admin.from('workout_assignments').delete().like('title', 'FV %')
  await admin.from('profiles').delete().eq('full_name', 'FV Stranger')

  // A stranger in the same tenant — the interesting case, since cross-TENANT is already
  // covered elsewhere and same-tenant leakage is the mistake that actually gets made.
  const { data: stranger } = await admin
    .from('profiles')
    .insert({ full_name: 'FV Stranger' })
    .select('id')
    .single()
  await admin
    .from('tenant_members')
    .insert({ tenant_id: tenantId, user_id: stranger.id, role: 'client', status: 'active' })

  const mkAsg = async (clientId, title) => {
    const { data } = await admin
      .from('workout_assignments')
      .insert({ tenant_id: tenantId, client_id: clientId, title })
      .select('id')
      .single()
    return data.id
  }
  const mine = await mkAsg(cp.id, 'FV Mine')
  const theirs = await mkAsg(stranger.id, 'FV Theirs')

  // --- storage paths ----------------------------------------------------------
  const myPath = `${tenantId}/${cp.id}/${mine}/${crypto.randomUUID()}`
  const theirPath = `${tenantId}/${stranger.id}/${theirs}/${crypto.randomUUID()}`

  const up = await bucket(client).upload(myPath, clip(), { contentType: 'video/mp4' })
  ok('client uploads to their own path', !up.error)

  const upOther = await bucket(client).upload(theirPath, clip(), { contentType: 'video/mp4' })
  ok("client CANNOT upload into another client's path", !!upOther.error)

  // A path whose tenant segment is a different uuid — the "land attacker content in someone
  // else's namespace" case the check-in bucket comment warns about.
  const foreignTenantPath = `${crypto.randomUUID()}/${cp.id}/${mine}/${crypto.randomUUID()}`
  const upForeign = await bucket(client).upload(foreignTenantPath, clip(), {
    contentType: 'video/mp4',
  })
  ok('client CANNOT upload into another TENANT namespace', !!upForeign.error)

  await bucket(admin).upload(theirPath, clip(), { contentType: 'video/mp4' })
  ok('client downloads their own video', !(await bucket(client).download(myPath)).error)
  ok(
    "client CANNOT download another client's video",
    !!(await bucket(client).download(theirPath)).error,
  )
  ok("trainer CAN download their client's video", !(await bucket(trainer).download(myPath)).error)

  const publicTry = await fetch(`${URL}/storage/v1/object/public/form-videos/${myPath}`)
  ok('the video bucket is NOT publicly readable', !publicTry.ok)

  const signed = await bucket(trainer).createSignedUrl(myPath, 60)
  ok('trainer can mint a signed URL to review', !!signed.data?.signedUrl)

  // The upload token the browser uses is minted server-side; a client asking for one on a
  // path they do not own must be refused by the same policy.
  const badToken = await bucket(client).createSignedUploadUrl(
    `${tenantId}/${stranger.id}/${theirs}/${crypto.randomUUID()}`,
  )
  ok("client CANNOT mint an upload token for someone else's path", !!badToken.error)

  // --- the record ---------------------------------------------------------------
  const row = (assignmentId, clientId, path) => ({
    tenant_id: tenantId,
    client_id: clientId,
    assignment_id: assignmentId,
    exercise_name: 'Back squat',
    storage_path: path,
    status: 'pending',
  })

  const { data: created, error: insErr } = await client
    .from('form_videos')
    .insert(row(mine, cp.id, myPath))
    .select('id')
    .single()
  ok('client records a video against their own workout', !insErr && !!created)

  const { error: wrongAsg } = await client
    .from('form_videos')
    .insert(row(theirs, cp.id, `${myPath}-x`))
  ok("client CANNOT hang a video off someone else's workout", !!wrongAsg)

  const { error: asClaimingOther } = await client
    .from('form_videos')
    .insert(row(theirs, stranger.id, `${theirPath}-x`))
  ok('client CANNOT record a video as another client', !!asClaimingOther)

  // --- who can move it to 'reviewed' -----------------------------------------------
  const { data: confirmed } = await client
    .from('form_videos')
    .update({ status: 'submitted' })
    .eq('id', created.id)
    .select('id')
  ok('client confirms their own upload (pending -> submitted)', (confirmed ?? []).length === 1)

  // A row-level policy cannot restrict COLUMNS, so the client's own update policy would
  // otherwise let them mark their video reviewed and write their own coaching note — which
  // clears it out of the trainer's queue unread. A trigger is the guard.
  const { error: selfReviewErr } = await client
    .from('form_videos')
    .update({ status: 'reviewed' })
    .eq('id', created.id)
  ok('client CANNOT mark their own video reviewed', !!selfReviewErr)

  const { error: forgedNote } = await client
    .from('form_videos')
    .update({ trainer_note: 'coach says looks great' })
    .eq('id', created.id)
  ok('client CANNOT forge trainer feedback', !!forgedNote)

  const { error: ownNoteErr } = await client
    .from('form_videos')
    .update({ client_note: 'felt heavy on the last rep' })
    .eq('id', created.id)
  ok('...but CAN still edit their own note', !ownNoteErr)

  const { data: reviewed } = await trainer
    .from('form_videos')
    .update({
      status: 'reviewed',
      trainer_note: 'Knee caves on rep 3 — widen the stance.',
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', created.id)
    .select('id, status, trainer_note')
  ok('trainer leaves feedback and marks it reviewed', reviewed?.[0]?.status === 'reviewed')
  ok('...and the client can read it', !!(await client.from('form_videos').select('trainer_note').eq('id', created.id)).data?.[0]?.trainer_note)

  // --- cross-client reads ------------------------------------------------------------
  const { data: theirRow } = await admin
    .from('form_videos')
    .insert({ ...row(theirs, stranger.id, theirPath), status: 'submitted' })
    .select('id')
    .single()
  const { data: clientSees } = await client.from('form_videos').select('id')
  ok(
    "client does NOT see another client's video record",
    !(clientSees ?? []).some((r) => r.id === theirRow.id),
  )
  const { data: trainerSees } = await trainer.from('form_videos').select('id')
  ok('trainer sees both', (trainerSees ?? []).length >= 2)

  // --- withdrawal is the client's alone -------------------------------------------------
  const { data: staffDelete } = await trainer
    .from('form_videos')
    .delete()
    .eq('id', created.id)
    .select('id')
  ok('a trainer CANNOT delete a video the client submitted', (staffDelete ?? []).length === 0)

  // A trainer cannot remove the FILE either, not just the row. Checked before the client's
  // own delete, while the object is still there to fail against.
  await bucket(trainer).remove([myPath])
  const { data: survived } = await bucket(admin).download(myPath)
  ok('a trainer cannot delete the object either', !!survived)

  // What deleteFormVideo does, in its order: object first, row only once that succeeded.
  // The ordering is the fix — deleting the row first meant a failed removal left an
  // unreachable file while the client had been told it was gone.
  const { error: objErr } = await bucket(client).remove([myPath])
  ok('the client CAN remove their own object', !objErr)

  const { data: goneObj } = await bucket(admin).download(myPath)
  ok('...and the FILE is actually gone, not just hidden', !goneObj)

  const { data: ownDelete } = await client
    .from('form_videos')
    .delete()
    .eq('id', created.id)
    .select('id')
  ok('the client CAN withdraw their own video', (ownDelete ?? []).length === 1)

  const { data: goneRow } = await client.from('form_videos').select('id').eq('id', created.id)
  ok('...leaving no record behind', (goneRow ?? []).length === 0)

  await admin.from('form_videos').delete().eq('tenant_id', tenantId)
  await admin.from('workout_assignments').delete().like('title', 'FV %')
  await admin.from('tenant_members').delete().eq('user_id', stranger.id)
  await admin.from('profiles').delete().eq('id', stranger.id)
  await bucket(admin).remove([myPath, theirPath])

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch((e) => {
  console.error('FATAL', e)
  process.exit(2)
})
