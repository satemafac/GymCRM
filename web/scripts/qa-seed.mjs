// QA sandbox: stand up (or tear down) an ISOLATED tenant with enough representative data to
// run every Phase 2 flow end-to-end — book → approve → log a workout → submit a check-in →
// reply → upload a photo → enable push. Safe to run against production: everything lives
// under its own `qa-sandbox` tenant and `qa-*@untapped.dev` logins, so it never touches the
// real studio, and `--teardown` removes all of it.
//
//   Local:  node --env-file=.env.local scripts/qa-seed.mjs
//           node --env-file=.env.local scripts/qa-seed.mjs --teardown
//   Hosted: add --linked. It targets the Supabase project this repo is linked to and PROMPTS
//           for the service_role key, hidden. Do not build an .env.production for this: every
//           prod var in Vercel is stored sensitive, so `vercel env pull` returns [SENSITIVE]
//           placeholders and cannot supply them anyway.
//
//             node scripts/qa-seed.mjs --status --linked      # read-only: is it there?
//             node scripts/qa-seed.mjs --teardown --linked    # remove it
//
// Requires SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY (or
// SUPABASE_SECRET_KEY). Uses the service role, which bypasses RLS — this is a fixture tool.
//
// The QA logins get a RANDOM password each run, printed at the end (override with
// QA_SEED_PASSWORD). Tear the sandbox down when you are finished: against production these
// are real, email-confirmed accounts, one of them a tenant owner.

import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createClient } from '@supabase/supabase-js'

// Ask for a secret without echoing it, and without it landing in shell history or on disk.
// readline's own writer is replaced so the typed characters are never rendered.
function promptHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('Need a terminal to prompt for the key. Run this interactively.'))
      return
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (chunk) => {
      // Render the prompt itself; swallow every keystroke echoed after it.
      if (chunk.includes(question)) process.stdout.write(question)
    }
    rl.question(question, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer.trim())
    })
  })
}

// --linked targets the hosted Supabase project this repo is linked to, and always prompts for
// the key rather than reading one from the environment.
//
// It has to ignore the environment entirely: the everyday invocation is
// `--env-file=.env.local`, which supplies the LOCAL url and key, and silently seeding
// production because a stale env var won is exactly the failure this flag exists to avoid.
// Deriving the target from supabase/.temp/project-ref means the hosted path needs no secrets
// file at all — nothing to create, forget about, or commit.
const linked = process.argv.includes('--linked')

let url, serviceKey
if (linked) {
  let ref
  try {
    ref = readFileSync('supabase/.temp/project-ref', 'utf8').trim()
  } catch {
    throw new Error('No linked Supabase project. Run `pnpm db:link` first, or set SUPABASE_URL.')
  }
  url = `https://${ref}.supabase.co`
  console.log(`Linked project: ${ref}`)
  console.log('The service_role key is in the Supabase dashboard → Project Settings → API Keys.')
  try {
    serviceKey = await promptHidden('service_role key (hidden): ')
  } catch (e) {
    // Expected when piped or run from CI — a bare message beats a stack trace.
    console.error(e.message)
    process.exit(2)
  }
  if (!serviceKey) {
    console.error('No key given.')
    process.exit(2)
  }
} else {
  url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY
  if (!url || !serviceKey) {
    throw new Error(
      'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) — or pass --linked\n' +
        'to target the linked hosted project and be prompted for the key.',
    )
  }
  if (/\[SENSITIVE\]|<.*>/.test(url)) {
    throw new Error(
      'SUPABASE_URL looks like a placeholder, not a URL. Vercel stores these variables as\n' +
        'sensitive, so `vercel env pull` writes [SENSITIVE] instead of the real value. Use\n' +
        '--linked instead: it needs no env file.',
    )
  }
}

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })

const SLUG = 'qa-sandbox'
// Generated per run and printed at the end — never committed. The previous fixed literal was
// a working, email-confirmed login (including a tenant OWNER) sitting in a repo on GitHub,
// against a script whose own header invites pointing it at production.
const PASSWORD =
  process.env.QA_SEED_PASSWORD ?? `qa-${randomBytes(12).toString('base64url')}`
const TRAINER_EMAIL = 'qa-trainer@untapped.dev'
const CLIENT_EMAIL = 'qa-client@untapped.dev'
const teardown = process.argv.includes('--teardown')
const statusOnly = process.argv.includes('--status')

// Which project are we actually pointed at? The same command seeds localhost or production
// depending on one env var, and nothing used to say which — so the only thing standing between
// "seed my laptop" and "create a tenant owner on the live app" was remembering what was in the
// shell. Print it, every run, before anything happens.
const host = (() => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
})()
const isLocal = /^(127\.0\.0\.1|localhost|\[::1\])(:|$)/.test(host)
console.log(`Target: ${host}${isLocal ? '  (local)' : '  ** REMOTE **'}\n`)

// Seeding a remote project has to be a deliberate act, not a consequence of which env file was
// loaded. Teardown and status are always allowed — you must be able to clean up and to check.
if (!isLocal && !teardown && !statusOnly && !process.argv.includes('--production')) {
  console.error(
    `Refusing to seed ${host}: this is not a local database.\n\n` +
      'This fixture creates real, email-confirmed logins — including an OWNER of the\n' +
      'qa-sandbox tenant, which on production is a working login to the live app. If that\n' +
      'is genuinely what you want, pass --production, and run --teardown the moment you are\n' +
      'finished.\n\n' +
      `  node --env-file=<file> scripts/qa-seed.mjs --production\n` +
      `  node --env-file=<file> scripts/qa-seed.mjs --teardown\n`,
  )
  process.exit(2)
}

const iso = (d) => d.toISOString()
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function findUserId(email) {
  // listUsers is paginated; the QA project is tiny, but page a couple times to be safe.
  for (let page = 1; page <= 5; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    const hit = data.users.find((u) => u.email === email)
    if (hit) return hit.id
    if (data.users.length < 200) break
  }
  return null
}

async function ensureUser(email, fullName) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  })
  if (error) {
    if (error.message.toLowerCase().includes('already')) {
      const id = await findUserId(email)
      // Re-point the existing login at THIS run's password, or the credentials printed at
      // the end would be wrong on every run after the first.
      if (id) {
        await admin.auth.admin.updateUserById(id, { password: PASSWORD })
        return id
      }
    }
    throw error
  }
  return data.user.id
}

async function doTeardown() {
  console.log('Tearing down QA sandbox…')
  const { data: tenant } = await admin.from('tenants').select('id').eq('slug', SLUG).maybeSingle()
  if (tenant) {
    // Best-effort storage cleanup first — objects aren't FK'd to the tenant, so a tenant
    // delete would otherwise orphan them.
    for (const bucket of ['avatars', 'check-in-photos']) {
      const { data: objs } = await admin.storage.from(bucket).list(tenant.id, { limit: 1000 })
      // list() is shallow; walk one level (tenant/<profile>/…) which is how we key paths.
      const paths = []
      for (const entry of objs ?? []) {
        const { data: sub } = await admin.storage.from(bucket).list(`${tenant.id}/${entry.name}`, { limit: 1000 })
        for (const f of sub ?? []) paths.push(`${tenant.id}/${entry.name}/${f.name}`)
      }
      if (paths.length) await admin.storage.from(bucket).remove(paths)
    }
    await admin.from('tenants').delete().eq('id', tenant.id) // cascades members/bookings/etc.
    console.log(`  ✓ removed tenant ${SLUG} (${tenant.id})`)
  }
  for (const email of [TRAINER_EMAIL, CLIENT_EMAIL]) {
    const id = await findUserId(email)
    if (id) {
      await admin.auth.admin.deleteUser(id) // cascades the profiles row
      console.log(`  ✓ removed ${email}`)
    }
  }
  console.log('QA sandbox removed.')
}

async function doSeed() {
  console.log('Seeding QA sandbox…')

  const trainerId = await ensureUser(TRAINER_EMAIL, 'QA Trainer')
  const clientId = await ensureUser(CLIENT_EMAIL, 'QA Client')

  const { data: tenant, error: tErr } = await admin
    .from('tenants')
    .upsert(
      {
        name: 'QA Sandbox Studio',
        slug: SLUG,
        bio: 'Throwaway tenant for end-to-end verification. Safe to delete.',
        branding: { theme: 'dark' },
        policies: { cancellation_window_hours: 24 },
      },
      { onConflict: 'slug' },
    )
    .select()
    .single()
  if (tErr) throw tErr
  const tenantId = tenant.id

  await admin
    .from('tenant_members')
    .upsert(
      [
        { tenant_id: tenantId, user_id: trainerId, role: 'owner', status: 'active' },
        { tenant_id: tenantId, user_id: clientId, role: 'client', status: 'active' },
      ],
      { onConflict: 'tenant_id,user_id' },
    )
    .throwOnError()
  // Onboard the client so they land straight on the dashboard; onboarding itself is tested
  // separately via a fresh invite (see docs/prod-verification.md).
  await admin
    .from('profiles')
    .update({
      client_type: 'hybrid',
      goals: 'Verification run — build strength',
      limitations: 'None',
      training_frequency: '3x/week',
      height_cm: 175,
      weight_kg: 72,
      onboarded_at: iso(new Date()),
    })
    .eq('id', clientId)

  // Wipe this tenant's transactional data so every run produces one clean, known state —
  // and, importantly, re-stamps the "due today" / "scheduled today" dates to the current day
  // rather than leaving a stale check-in from a run days ago. Everything here is tenant-scoped
  // and cascades where it needs to (a form deletes its questions + schedule; a template its
  // items). check_ins reference form/schedule as SET NULL, so they're cleared explicitly.
  await admin.from('check_ins').delete().eq('tenant_id', tenantId)
  await admin.from('workout_assignments').delete().eq('tenant_id', tenantId)
  await admin.from('workout_templates').delete().eq('tenant_id', tenantId)
  await admin.from('check_in_forms').delete().eq('tenant_id', tenantId)
  await admin.from('availability_rules').delete().eq('tenant_id', tenantId)
  // Reset credits to a known 5 rather than granting another 5 on top each run.
  await admin.from('credit_ledger').delete().eq('tenant_id', tenantId)
  await admin.from('credit_balances').delete().eq('tenant_id', tenantId)

  // Location + availability every weekday, so a bookable slot always exists.
  const { data: location } = await admin
    .from('locations')
    .upsert(
      { tenant_id: tenantId, name: 'QA Studio', slug: 'qa-studio', timezone: 'America/New_York' },
      { onConflict: 'tenant_id,slug' },
    )
    .select()
    .single()
  await admin
    .from('availability_rules')
    .insert(
      [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        tenant_id: tenantId,
        location_id: location.id,
        trainer_id: trainerId,
        weekday,
        start_time: '06:00',
        end_time: '20:00',
        slot_minutes: 60,
      })),
    )
    .throwOnError()

  // Credits so the client can actually request bookings (no live Stripe needed).
  await admin
    .rpc('grant_credits', {
      _tenant: tenantId,
      _client: clientId,
      _amount: 5,
      _type: 'purchase',
      _note: 'QA sandbox grant',
    })
    .throwOnError()

  // Exercises → template → assignment for today, so there's a workout to log actuals against.
  const { data: ex } = await admin
    .from('exercises')
    .upsert(
      [
        { tenant_id: tenantId, name: 'Back Squat', category: 'Legs' },
        { tenant_id: tenantId, name: 'Bench Press', category: 'Chest' },
      ],
      { onConflict: 'tenant_id,name,category' },
    )
    .select()
  const { data: template } = await admin
    .from('workout_templates')
    .insert({ tenant_id: tenantId, name: 'QA Full Body A', created_by: trainerId })
    .select()
    .single()
  await admin
    .from('workout_template_items')
    .insert(
      (ex ?? []).map((e, i) => ({
        tenant_id: tenantId,
        template_id: template.id,
        exercise_id: e.id,
        position: i,
        sets: 3,
        reps: '8-10',
        rest_seconds: 90,
      })),
    )
    .throwOnError()
  await admin
    .from('workout_assignments')
    .insert({
      tenant_id: tenantId,
      client_id: clientId,
      template_id: template.id,
      title: 'QA Full Body A',
      scheduled_on: today(),
      status: 'assigned',
    })
    .throwOnError()

  // Check-in form + questions + a due check-in for today, so the client can submit one and
  // the trainer can reply.
  const { data: form } = await admin
    .from('check_in_forms')
    .insert({ tenant_id: tenantId, name: 'QA Weekly Check-in', created_by: trainerId })
    .select()
    .single()
    .throwOnError()
  // Every row carries the SAME keys: a heterogeneous bulk insert makes PostgREST send an
  // explicit NULL for any key a row omits (not the column default), which would trip the
  // NOT NULL on `required`.
  await admin
    .from('check_in_questions')
    .insert([
      { tenant_id: tenantId, form_id: form.id, position: 0, prompt: 'How was your week?', type: 'scale', required: true, config: { min: 1, max: 10 } },
      { tenant_id: tenantId, form_id: form.id, position: 1, prompt: 'Anything I should know?', type: 'text', required: false, config: {} },
      { tenant_id: tenantId, form_id: form.id, position: 2, prompt: 'Front progress photo', type: 'photo', required: false, config: {} },
    ])
    .throwOnError()
  await admin
    .from('check_in_schedules')
    .upsert(
      { tenant_id: tenantId, form_id: form.id, client_id: clientId, starts_on: today() },
      { onConflict: 'form_id,client_id' },
    )
    .throwOnError()
  // A concrete due check-in for today (deterministic — doesn't depend on cadence math).
  await admin
    .from('check_ins')
    .insert({
      tenant_id: tenantId,
      form_id: form.id,
      client_id: clientId,
      title: 'QA Weekly Check-in',
      due_on: today(),
      status: 'pending',
    })
    .throwOnError()

  console.log(`\n✓ QA sandbox ready — tenant ${SLUG} (${tenantId})`)
  console.log('  Trainer:  ' + TRAINER_EMAIL + '  /  ' + PASSWORD)
  console.log('  Client:   ' + CLIENT_EMAIL + '  /  ' + PASSWORD)
  console.log('  Seeded: 5 credits · all-week availability · 1 workout (today) · 1 due check-in (today)')
  console.log('  Follow docs/prod-verification.md, then run with --teardown to remove it all.')
}

// Read-only: is the sandbox present on the project we are pointed at?
//
// This exists because "was qa:seed ever run against production?" was, for a while, a question
// nobody could answer — and the honest answer mattered, because until 2026-08-14 the seeder
// used a password committed to the repo. Checking should not require hand-writing a query.
async function doStatus() {
  const { data: tenant } = await admin
    .from('tenants')
    .select('id, created_at')
    .eq('slug', SLUG)
    .maybeSingle()

  const users = []
  for (const email of [TRAINER_EMAIL, CLIENT_EMAIL]) {
    if (await findUserId(email)) users.push(email)
  }

  if (!tenant && users.length === 0) {
    console.log(`✓ Clean — no ${SLUG} tenant and no qa-* logins on ${host}.`)
    return
  }

  console.log(`⚠ The QA sandbox EXISTS on ${host}:`)
  if (tenant) console.log(`  tenant ${SLUG} (${tenant.id}), created ${tenant.created_at}`)
  for (const email of users) console.log(`  login  ${email}`)
  if (!isLocal) {
    console.log(
      '\n  These are real logins to this project, and qa-trainer OWNS that tenant.\n' +
        '  If it was seeded before 2026-08-14 the password is the one that used to be in the\n' +
        '  repo — treat it as compromised. Remove it:\n\n' +
        '    node --env-file=<file> scripts/qa-seed.mjs --teardown\n',
    )
  }
}

;(statusOnly ? doStatus() : teardown ? doTeardown() : doSeed())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
