// The trainer hears when a client finishes a workout (O21, 20261106000002).
//
// Driven through lib/workout-finish.ts — the body of the finishWorkout action — signed in as a
// real client, with the trainer reading his own bell through RLS. What must hold:
//   * finishing tells every active staff member once, in-app, linking to that workout;
//   * it says who, which workout, how long and how many sets — never a weight, nor the note the
//     client typed at the end (a notice lands on a lock screen);
//   * a second tap, a retry or a resubmit tells him nothing more, and is not an error;
//   * the client cannot see the trainer's notice, and cannot finish someone else's workout;
//   * the words themselves (lib/workout-done.ts).
//
// The client is one the suite makes (wd-client-<stamp>@untapped.dev), swept by prefix at the
// start and in a finally with everything hanging off it; the last assertion compares every
// notification, assignment, set, profile and membership with how the run found them.
//
// Runs under tsx with --conditions=react-server: lib/workout-finish.ts imports 'server-only'
// and reaches lib/push.ts. The Resend and VAPID keys are cleared before that code loads, so a
// run never emails or pushes to anyone.
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'

process.env.RESEND_API_KEY = ''
process.env.VAPID_PRIVATE_KEY = ''

const URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const mk = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } })

let pass = 0,
  fail = 0
const ok = (l, c) => {
  if (c) pass++
  else fail++
  console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`)
}

const PREFIX = 'wd-'
const TITLE = 'VERIFY Leg Day'
const NOTE = 'Left knee felt sore on the last set'

async function run() {
  const { workoutDoneBody, workoutDoneTitle } = await import('../src/lib/workout-done.ts')
  const { finishWorkoutAndNotify } = await import('../src/lib/workout-finish.ts')

  // ---- the words ----------------------------------------------------------------------
  const at = (min) => new Date(Date.UTC(2026, 10, 6, 6, 0) + min * 60_000).toISOString()
  ok('how long and how many: "42 min · 3 sets"', workoutDoneBody([{ performed_at: at(0), completed: true }, { performed_at: at(20), completed: true }, { performed_at: at(42), completed: true }]) === '42 min · 3 sets')
  ok('one set has no length worth stating', workoutDoneBody([{ performed_at: at(0), completed: true }]) === '1 set')
  ok('a set marked not done does not count', workoutDoneBody([{ performed_at: at(0), completed: true }, { performed_at: at(30), completed: false }]) === '1 set')
  ok('nothing logged says so', workoutDoneBody([]) === 'No sets logged')
  ok('the title says who and which', workoutDoneTitle('Sam', 'Leg Day') === 'Sam finished Leg Day')

  // ---- the people ---------------------------------------------------------------------
  const trainer = mk()
  const client = mk()
  await trainer.auth.signInWithPassword({ email: 'trainer@untapped.dev', password: 'devpassword123' })
  const { data: t } = await admin.from('tenants').select('id').eq('slug', 'untapped-potential').single()
  const tenantId = t.id
  const { data: tp } = await admin.from('profiles').select('id').eq('email', 'trainer@untapped.dev').single()
  const trainerId = tp.id
  const stamp = Date.now()

  const clearPeople = async () => {
    const { data: mine } = await admin.from('profiles').select('id, auth_user_id').like('email', `${PREFIX}%@untapped.dev`)
    const ids = (mine ?? []).map((p) => p.id)
    if (ids.length === 0) return
    const { data: work } = await admin.from('workout_assignments').select('id').in('client_id', ids)
    const workIds = (work ?? []).map((w) => w.id)
    if (workIds.length) {
      await admin.from('notifications').delete().in('link', workIds.map((id) => `/dashboard/workouts/${id}`))
      await admin.from('logged_sets').delete().in('assignment_id', workIds)
      await admin.from('workout_assignments').delete().in('id', workIds)
    }
    for (const p of mine ?? []) if (p.auth_user_id) await admin.auth.admin.deleteUser(p.auth_user_id)
    await admin.from('notifications').delete().in('recipient_id', ids)
    await admin.from('tenant_members').delete().in('user_id', ids)
    await admin.from('profiles').delete().in('id', ids)
  }
  const dbState = async () => {
    const count = async (table) => (await admin.from(table).select('*', { count: 'exact', head: true })).count
    return JSON.stringify({
      notifications: await count('notifications'),
      assignments: await count('workout_assignments'),
      sets: await count('logged_sets'),
      profiles: await count('profiles'),
      members: await count('tenant_members'),
    })
  }
  await clearPeople()
  const found = await dbState()

  try {
    const makeClient = async (tag, name) => {
      const { data, error } = await admin.auth.admin.createUser({
        email: `${PREFIX}${tag}-${stamp}@untapped.dev`,
        password: 'devpassword123',
        email_confirm: true,
        user_metadata: { full_name: name },
      })
      if (error) throw new Error(`could not create ${tag}: ${error.message}`)
      await admin.from('tenant_members').insert({ tenant_id: tenantId, user_id: data.user.id, role: 'client', status: 'active' })
      return data.user.id
    }
    const clientId = await makeClient('client', 'Workout Client')
    const otherId = await makeClient('other', 'Other Client')
    const { data: signedIn } = await client.auth.signInWithPassword({ email: `${PREFIX}client-${stamp}@untapped.dev`, password: 'devpassword123' })
    ok('fixture: the suite signs in as a client of its own', signedIn?.user?.id === clientId)

    const { data: works, error: wErr } = await admin
      .from('workout_assignments')
      .insert([
        { tenant_id: tenantId, client_id: clientId, title: TITLE, status: 'assigned' },
        { tenant_id: tenantId, client_id: otherId, title: `${TITLE} (someone else's)`, status: 'assigned' },
      ])
      .select('id, client_id')
    if (wErr) throw wErr
    const mine = works.find((w) => w.client_id === clientId).id
    const theirs = works.find((w) => w.client_id === otherId).id
    const { data: exercise } = await admin.from('exercises').select('id').eq('tenant_id', tenantId).limit(1).single()
    const now = Date.now()
    await admin.from('logged_sets').insert(
      [0, 18, 35].map((min, i) => ({
        tenant_id: tenantId,
        assignment_id: mine,
        exercise_id: exercise.id,
        client_set_id: randomUUID(),
        set_number: i + 1,
        reps: 8,
        weight_kg: 102.5,
        completed: true,
        performed_at: new Date(now - (35 - min) * 60_000).toISOString(),
      })),
    )

    // ---- finishing ---------------------------------------------------------------------
    const first = await finishWorkoutAndNotify(client, mine, NOTE)
    ok('the client finishes their workout', !first.error)
    const { data: row } = await admin.from('workout_assignments').select('status, completed_at, client_note').eq('id', mine).single()
    ok('…and it is completed, with their note kept on the workout', row.status === 'completed' && !!row.completed_at && row.client_note === NOTE)

    const bell = async (db) =>
      ((await db.from('notifications').select('recipient_id, type, title, body, link').eq('link', `/dashboard/workouts/${mine}`)).data ?? [])
    const his = await bell(trainer)
    ok('the trainer hears it once, on his own bell', his.length === 1 && his[0].recipient_id === trainerId && his[0].type === 'workout_completed')
    ok('…who and which workout', his[0]?.title === `Workout Client finished ${TITLE}`)
    ok('…how long and how many sets', his[0]?.body === '35 min · 3 sets')
    ok('…and never a weight or the note they typed', !/102|kg|knee|sore/i.test(`${his[0]?.title} ${his[0]?.body}`))

    const again = await finishWorkoutAndNotify(client, mine, 'tapped twice')
    ok('a second tap is not an error', !again.error)
    ok('…tells him nothing more', (await bell(trainer)).length === 1)
    const { data: kept } = await admin.from('workout_assignments').select('client_note').eq('id', mine).single()
    ok('…and does not overwrite what they wrote the first time', kept.client_note === NOTE)

    ok("the client cannot read the trainer's notice", (await bell(client)).length === 0)

    const stolen = await finishWorkoutAndNotify(client, theirs, '')
    const { data: theirRow } = await admin.from('workout_assignments').select('status').eq('id', theirs).single()
    ok("a client cannot finish someone else's workout", !!stolen.error && theirRow.status === 'assigned')
    const { count: theirNotices } = await admin
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('link', `/dashboard/workouts/${theirs}`)
    ok('…and nobody is told it was', theirNotices === 0)
  } finally {
    await clearPeople()
  }
  ok('everyone else is as the suite found them: notifications, workouts, sets, people', (await dbState()) === found)

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
