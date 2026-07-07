import { Resend } from 'resend'

const apiKey = process.env.RESEND_API_KEY
const from = process.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev'

// Lazily constructed so the app boots without a key (invite still records; email is skipped).
function client(): Resend | null {
  if (!apiKey || apiKey.startsWith('re_placeholder')) return null
  return new Resend(apiKey)
}

export async function sendInviteEmail(opts: {
  to: string
  tenantName: string
  inviterName?: string | null
  acceptUrl: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'RESEND_API_KEY not configured' }

  const inviter = opts.inviterName ? `${opts.inviterName} at ` : ''
  const { error } = await resend.emails.send({
    from,
    to: opts.to,
    subject: `You've been invited to ${opts.tenantName}`,
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto">
        <h2>Join ${opts.tenantName}</h2>
        <p>${inviter}${opts.tenantName} invited you to their training platform.</p>
        <p><a href="${opts.acceptUrl}" style="display:inline-block;background:#00e08a;color:#04140d;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">Accept invitation</a></p>
        <p style="color:#6b7280;font-size:13px">Or paste this link: ${opts.acceptUrl}</p>
      </div>`,
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}
