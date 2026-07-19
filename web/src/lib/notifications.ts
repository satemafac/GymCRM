import { createAdminClient } from '@/lib/supabase/admin'
import { sendBookingRequestEmail, sendBookingDecisionEmail } from '@/lib/email'
import { formatDateTime } from '@/lib/utils'

// Times in emails are shown in the studio's local timezone (both locations are Eastern);
// revisit if tenants span timezones.
const DEFAULT_TZ = 'America/New_York'

// Email the tenant's staff that a client requested one or more sessions. Best-effort:
// runs after the booking is already committed and never throws into the booking flow.
export async function notifyBookingRequest(params: {
  tenantId: string
  clientId: string
  startsAts: string[]
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [{ data: client }, { data: staff }] = await Promise.all([
      admin.from('profiles').select('full_name, email').eq('id', params.clientId).maybeSingle(),
      admin
        .from('tenant_members')
        .select('user_id')
        .eq('tenant_id', params.tenantId)
        .eq('status', 'active')
        .in('role', ['owner', 'trainer', 'admin']),
    ])
    const staffIds = (staff ?? []).map((s) => s.user_id)
    if (staffIds.length === 0) return
    const { data: staffProfiles } = await admin.from('profiles').select('email').in('id', staffIds)
    const emails = (staffProfiles ?? []).map((p) => p.email).filter((e): e is string => !!e)
    if (emails.length === 0) return

    const clientName = client?.full_name || client?.email || 'A client'
    const lines = params.startsAts.map((s) => formatDateTime(s, DEFAULT_TZ) + ' ET')
    await Promise.all(emails.map((to) => sendBookingRequestEmail({ to, clientName, lines })))
  } catch {
    // Notifications are non-critical; swallow errors.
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
