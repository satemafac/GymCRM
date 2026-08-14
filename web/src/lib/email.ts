import { Resend } from 'resend'

const apiKey = process.env.RESEND_API_KEY
const from = process.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev'
const appUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://untapped-potential-rho.vercel.app'

// Lazily constructed so the app boots without a key (invite still records; email is skipped).
function client(): Resend | null {
  if (!apiKey || apiKey.startsWith('re_placeholder')) return null
  return new Resend(apiKey)
}

const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#73db00;color:#0d0d0d;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${label}</a>`
const wrap = (inner: string) =>
  `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;color:#111">${inner}</div>`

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

// A client requested one or more sessions — notify a trainer.
export async function sendBookingRequestEmail(opts: {
  to: string
  clientName: string
  lines: string[]
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const items = opts.lines.map((l) => `<li>${l}</li>`).join('')
  const { error } = await resend.emails.send({
    from,
    to: opts.to,
    subject: `New session request from ${opts.clientName}`,
    html: wrap(
      `<h2 style="margin:0 0 8px">New session request</h2>
       <p><strong>${opts.clientName}</strong> requested:</p>
       <ul>${items}</ul>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'Review request')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

// A trainer approved or declined a request — notify the client.
// Tell the tenant's staff that a client bought sessions. Stripe emails the payer a
// receipt; this is the trainer's copy, so they see credits arrive without watching Stripe.
export async function sendPurchaseEmail(opts: {
  to: string
  clientName: string
  packageName: string
  sessions: number
  amountText: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const { error } = await resend.emails.send({
    from,
    to: opts.to,
    subject: `${opts.clientName} bought ${opts.packageName}`,
    html: wrap(
      `<h2 style="margin:0 0 8px">Package purchased</h2>
       <p><strong>${opts.clientName}</strong> bought <strong>${opts.packageName}</strong>
          (${opts.sessions} session${opts.sessions === 1 ? '' : 's'}) for ${opts.amountText}.</p>
       <p>The credits are already on their account — they can book straight away.</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'Open your dashboard')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

export async function sendBookingDecisionEmail(opts: {
  to: string
  tenantName: string
  whenText: string
  approved: boolean
  /** Set when the session belongs to a family member — the guardian gets the email. */
  forName?: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const verb = opts.approved ? 'confirmed' : 'declined'
  const whose = opts.forName ? `${opts.forName}'s` : 'Your'
  const note = opts.approved
    ? 'See you then.'
    : `${opts.forName ? 'The' : 'Your'} session credit has been restored — pick another time whenever you like.`
  const { error } = await resend.emails.send({
    from,
    to: opts.to,
    subject: `${whose} session was ${verb}`,
    html: wrap(
      `<h2 style="margin:0 0 8px">Session ${verb}</h2>
       <p>${whose} session on <strong>${opts.whenText}</strong> with ${opts.tenantName} was <strong>${verb}</strong>.</p>
       <p>${note}</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'Open your dashboard')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

export async function sendCheckInReminderEmail(opts: {
  to: string
  tenantName: string
  title: string
  dueText: string
  checkInId: string
  /** Set when the check-in belongs to a family member — the guardian gets the email. */
  forName?: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const whose = opts.forName ? `${opts.forName}'s` : 'Your'
  const { error } = await resend.emails.send({
    from,
    to: opts.to,
    subject: `${whose} ${opts.title} is due`,
    html: wrap(
      `<h2 style="margin:0 0 8px">${opts.title}</h2>
       <p>${whose} check-in with ${opts.tenantName} is due <strong>${opts.dueText}</strong>.</p>
       <p>It takes a couple of minutes, and it's what your coaching is built on — your trainer reads every one.</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard/check-ins/${opts.checkInId}`, 'Open your check-in')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

// The trainer noticed a client running low and tapped Remind. Deliberately not automated:
// a nudge is only welcome when a human decided it was warranted, and an auto-mailer that
// fires the moment a balance hits two would read as dunning.
export async function sendLowCreditsEmail(opts: {
  to: string
  tenantName: string
  balance: number
  /** Set when the credits belong to a family member — the guardian gets the email. */
  forName?: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const whose = opts.forName ? `${opts.forName}'s` : 'Your'
  const count =
    opts.balance === 0
      ? `${whose.toLowerCase() === 'your' ? "You've" : `${opts.forName} has`} used all of the sessions`
      : `${whose} balance is down to <strong>${opts.balance} session${opts.balance === 1 ? '' : 's'}</strong>`
  const { error } = await resend.emails.send({
    from,
    to: opts.to,
    subject: opts.balance === 0 ? 'Out of sessions' : `${whose} sessions are running low`,
    html: wrap(
      `<h2 style="margin:0 0 8px">Time to top up</h2>
       <p>${count} with ${opts.tenantName}.</p>
       <p>Grab another package whenever you're ready — your schedule and history stay exactly as they are.</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'View packages')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}
