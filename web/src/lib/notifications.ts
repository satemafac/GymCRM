import { createAdminClient } from '@/lib/supabase/admin'
import { sendBookingRequestEmail, sendBookingDecisionEmail, sendPurchaseEmail } from '@/lib/email'
import { formatDateTime } from '@/lib/utils'

// Times in emails are shown in the studio's local timezone (both locations are Eastern);
// revisit if tenants span timezones.
const DEFAULT_TZ = 'America/New_York'

type Admin = ReturnType<typeof createAdminClient>

// Every active owner/trainer/admin address for a tenant.
async function staffEmails(admin: Admin, tenantId: string): Promise<string[]> {
  const { data: staff } = await admin
    .from('tenant_members')
    .select('user_id')
    .eq('tenant_id', tenantId)
    .eq('status', 'active')
    .in('role', ['owner', 'trainer', 'admin'])
  const staffIds = (staff ?? []).map((s) => s.user_id)
  if (staffIds.length === 0) return []
  const { data: profiles } = await admin.from('profiles').select('email').in('id', staffIds)
  return (profiles ?? []).map((p) => p.email).filter((e): e is string => !!e)
}

// A dependent has no inbox — fall back to their guardian's name for display.
async function clientDisplayName(admin: Admin, clientId: string): Promise<string> {
  const { data } = await admin
    .from('profiles')
    .select('full_name, email')
    .eq('id', clientId)
    .maybeSingle()
  return data?.full_name || data?.email || 'A client'
}

// Email the tenant's staff that a client requested one or more sessions. Best-effort:
// runs after the booking is already committed and never throws into the booking flow.
export async function notifyBookingRequest(params: {
  tenantId: string
  clientId: string
  startsAts: string[]
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [clientName, emails] = await Promise.all([
      clientDisplayName(admin, params.clientId),
      staffEmails(admin, params.tenantId),
    ])
    if (emails.length === 0) return

    const lines = params.startsAts.map((s) => formatDateTime(s, DEFAULT_TZ) + ' ET')
    await Promise.all(emails.map((to) => sendBookingRequestEmail({ to, clientName, lines })))
  } catch {
    // Notifications are non-critical; swallow errors.
  }
}

// Email the tenant's staff that a client bought a package. Called from the Stripe
// webhook AFTER credits are granted, so the trainer learns about a sale without
// watching the Stripe dashboard. Best-effort — never fails the webhook (a thrown
// error here would make Stripe retry an already-fulfilled order).
export async function notifyPurchase(params: {
  tenantId: string
  clientId: string
  packageId: string | null
  sessions: number
  amountCents: number | null
  currency: string | null
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [clientName, emails, { data: pkg }] = await Promise.all([
      clientDisplayName(admin, params.clientId),
      staffEmails(admin, params.tenantId),
      params.packageId
        ? admin.from('packages').select('name').eq('id', params.packageId).maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    if (emails.length === 0) return

    const amountText =
      params.amountCents == null
        ? ''
        : new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: (params.currency ?? 'usd').toUpperCase(),
          }).format(params.amountCents / 100)

    await Promise.all(
      emails.map((to) =>
        sendPurchaseEmail({
          to,
          clientName,
          packageName: pkg?.name ?? `${params.sessions} sessions`,
          sessions: params.sessions,
          amountText,
        }),
      ),
    )
  } catch {
    // ignore
  }
}

// Email the client that their request was approved or declined.
export async function notifyBookingDecision(params: {
  tenantId: string
  clientId: string
  startsAt: string
  approved: boolean
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [{ data: tenant }, { data: client }] = await Promise.all([
      admin.from('tenants').select('name').eq('id', params.tenantId).maybeSingle(),
      admin
        .from('profiles')
        .select('full_name, email, managed_by')
        .eq('id', params.clientId)
        .maybeSingle(),
    ])

    // A family member has no login and no inbox of their own — their guardian gets
    // the email, addressed on their behalf.
    let to = client?.email ?? null
    let forName: string | undefined
    if (!to && client?.managed_by) {
      const { data: guardian } = await admin
        .from('profiles')
        .select('email')
        .eq('id', client.managed_by)
        .maybeSingle()
      to = guardian?.email ?? null
      forName = client.full_name || 'Your family member'
    }
    if (!to) return

    await sendBookingDecisionEmail({
      to,
      tenantName: tenant?.name ?? 'your studio',
      whenText: formatDateTime(params.startsAt, DEFAULT_TZ) + ' ET',
      approved: params.approved,
      forName,
    })
  } catch {
    // ignore
  }
}
