// Dev seed: first tenant (Untapped Potential) + a dev trainer and client.
// Uses the Supabase service-role key (bypasses RLS) and the Auth admin API.
// Run after the database is up:  pnpm seed
// Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.

import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'

config({ path: '.env.local' })

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !serviceKey) {
  throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) before seeding')
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function ensureUser(email: string, password: string, fullName: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  })
  if (error) {
    if (error.message.toLowerCase().includes('already')) {
      const { data: list } = await admin.auth.admin.listUsers()
      const existing = list.users.find((u) => u.email === email)
      if (existing) return existing.id
    }
    throw error
  }
  return data.user!.id
}

async function main() {
  console.log('Seeding foundation dev data...')

  const trainerId = await ensureUser('trainer@untapped.dev', 'devpassword123', 'Terrence Warfield')
  const clientId = await ensureUser('client@untapped.dev', 'devpassword123', 'Delina Client')

  // First tenant (service role bypasses RLS).
  const { data: tenant, error: tenantErr } = await admin
    .from('tenants')
    .upsert(
      {
        name: 'Untapped Potential Performance',
        slug: 'untapped-potential',
        branding: { theme: 'dark', primary_color: '#00e08a', accent_color: '#1e90ff' },
        locations: [
          { id: 'md', name: 'Frederick, MD', slug: 'frederick', timezone: 'America/New_York' },
          { id: 'va', name: 'Vienna, VA', slug: 'vienna', timezone: 'America/New_York' },
        ],
        // Both knobs the business screen edits. credit_validity_days is the trainer's
        // stated policy: a one-off package is good for 90 days. waiver_text is deliberately
        // left unset — a brand-new business genuinely has no waiver until someone writes one.
        policies: { cancellation_window_hours: 24, credit_validity_days: 90 },
      },
      { onConflict: 'slug' },
    )
    .select()
    .single()
  if (tenantErr) throw tenantErr

  // Owner (trainer) + client memberships.
  const { error: memberErr } = await admin.from('tenant_members').upsert(
    [
      { tenant_id: tenant.id, user_id: trainerId, role: 'owner', status: 'active' },
      { tenant_id: tenant.id, user_id: clientId, role: 'client', status: 'active' },
    ],
    { onConflict: 'tenant_id,user_id' },
  )
  if (memberErr) throw memberErr

  // Fill the client's onboarding baseline.
  const { error: profileErr } = await admin
    .from('profiles')
    .update({
      client_type: 'hybrid',
      goals: 'Body recomposition; build strength',
      limitations: 'None reported',
      training_frequency: '3x/week',
      height_cm: 170,
      weight_kg: 68,
    })
    .eq('id', clientId)
  if (profileErr) throw profileErr

  console.log(`✓ Tenant ${tenant.slug} (${tenant.id})`)
  console.log('  trainer@untapped.dev / devpassword123 (owner)')
  console.log('  client@untapped.dev  / devpassword123 (client)')
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
