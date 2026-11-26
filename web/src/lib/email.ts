import { Resend } from 'resend'
import { escapeHtml as esc, senderHeaders, type TenantSender } from '@/lib/email-sender'
import { hasNoSessions, sessionsText } from '@/lib/package-text'

const apiKey = process.env.RESEND_API_KEY
const from = process.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev'
const appUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://untapped-potential-rho.vercel.app'

// From and Reply-To for one send. A studio's email carries its business name and replies reach
// its owner (lib/email-sender.ts is the boundary); `null` is the platform speaking for itself —
// what a trainer gets about their own clients — and is exactly the old bare `from`. Every send
// takes a `sender` so none can forget it: get one from tenantSender() (lib/tenant-sender.ts).
const envelope = (sender: TenantSender | null) =>
  senderHeaders({ businessName: sender?.name, ownerEmail: sender?.ownerEmail, platformAddress: from })

// Lazily constructed so the app boots without a key (invite still records; email is skipped).
function client(): Resend | null {
  if (!apiKey || apiKey.startsWith('re_placeholder')) return null
  return new Resend(apiKey)
}

const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#73db00;color:#0d0d0d;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${label}</a>`
const wrap = (inner: string) =>
  `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;color:#111">${inner}</div>`

/**
 * The invitation body, shared by the single send and the bulk send.
 *
 * Extracted when bulk invites landed: two copies of this markup would have drifted, and the
 * one that drifts is always the one a real client actually receives.
 */
export function inviteHtml(opts: {
  tenantName: string
  inviterName?: string | null
  acceptUrl: string
}): string {
  const inviter = opts.inviterName ? `${opts.inviterName} at ` : ''
  return `
      <div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto">
        <h2>Join ${esc(opts.tenantName)}</h2>
        <p>${esc(inviter + opts.tenantName)} invited you to their training platform.</p>
        <p><a href="${opts.acceptUrl}" style="display:inline-block;background:#00e08a;color:#04140d;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">Accept invitation</a></p>
        <p style="color:#6b7280;font-size:13px">Or paste this link: ${opts.acceptUrl}</p>
      </div>`
}

export async function sendInviteEmail(opts: {
  to: string
  /** The studio this is from — tenantSender(); null keeps the platform identity. */
  sender: TenantSender | null
  tenantName: string
  inviterName?: string | null
  acceptUrl: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'RESEND_API_KEY not configured' }

  const { error } = await resend.emails.send({
    ...envelope(opts.sender),
    to: opts.to,
    subject: `You've been invited to ${opts.tenantName}`,
    html: inviteHtml(opts),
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
  const items = opts.lines.map((l) => `<li>${esc(l)}</li>`).join('')
  const { error } = await resend.emails.send({
    // To the studio's own staff: the platform telling them, so no studio identity.
    ...envelope(null),
    to: opts.to,
    subject: `New session request from ${opts.clientName}`,
    html: wrap(
      `<h2 style="margin:0 0 8px">New session request</h2>
       <p><strong>${esc(opts.clientName)}</strong> requested:</p>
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
    // To the studio's own staff: the platform telling them, so no studio identity.
    ...envelope(null),
    to: opts.to,
    subject: `${opts.clientName} bought ${opts.packageName}`,
    html: wrap(
      `<h2 style="margin:0 0 8px">Package purchased</h2>
       <p><strong>${esc(opts.clientName)}</strong> bought <strong>${esc(opts.packageName)}</strong>
          (${esc(sessionsText(opts.sessions).toLowerCase())}) for ${esc(opts.amountText)}.</p>
       ${hasNoSessions(opts.sessions) ? '' : '<p>The credits are already on their account — they can book straight away.</p>'}
       <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'Open your dashboard')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

export async function sendBookingDecisionEmail(opts: {
  to: string
  /** The studio this is from — tenantSender(); null keeps the platform identity. */
  sender: TenantSender | null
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
    ...envelope(opts.sender),
    to: opts.to,
    subject: `${whose} session was ${verb}`,
    html: wrap(
      `<h2 style="margin:0 0 8px">Session ${verb}</h2>
       <p>${esc(whose)} session on <strong>${esc(opts.whenText)}</strong> with ${esc(opts.tenantName)} was <strong>${verb}</strong>.</p>
       <p>${esc(note)}</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'Open your dashboard')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

// The trainer put a session in the diary for them. Deliberately NOT sendBookingDecisionEmail
// with approved:true — "your session was confirmed" answers a request they never made, and a
// client who reads that goes looking for what they supposedly asked for. This one tells them
// something new happened.
export async function sendBookingCreatedEmail(opts: {
  to: string
  /** The studio this is from — tenantSender(); null keeps the platform identity. */
  sender: TenantSender | null
  tenantName: string
  whenText: string
  /** Set when the session belongs to a family member — the guardian gets the email. */
  forName?: string
  /** A weekly series (O5): the slot, how many sessions, and from when to when. */
  series?: { slotText: string; count: number; span: string }
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const whose = opts.forName ? `${opts.forName} has` : 'You have'
  const s = opts.series
  const subject = s
    ? opts.forName
      ? `${opts.forName} has weekly sessions booked`
      : 'Your trainer booked your weekly sessions'
    : opts.forName
      ? `${opts.forName} has a session booked`
      : 'Your trainer booked you a session'
  const body = s
    ? `<h2 style="margin:0 0 8px">Weekly sessions booked</h2>
       <p>${esc(opts.tenantName)} has booked ${esc(opts.forName ? `${opts.forName} in` : 'you in')} every week:
          <strong>${esc(s.slotText)}</strong>, ${s.count} session${s.count === 1 ? '' : 's'} (${esc(s.span)}).
          ${esc(whose)} nothing to confirm — they are already in the diary.</p>
       <p>${s.count} session credit${s.count === 1 ? ' has' : 's have'} been used. If a week doesn't
          work, cancel just that one in the app.</p>`
    : `<h2 style="margin:0 0 8px">Session booked</h2>
       <p>${esc(opts.tenantName)} has booked ${esc(opts.forName ? `${opts.forName} in` : 'you in')} for
          <strong>${esc(opts.whenText)}</strong>. ${esc(whose)} nothing to confirm — it is already in the diary.</p>
       <p>One session credit has been used. If the time doesn't work, cancel in the app and
          get in touch.</p>`
  const { error } = await resend.emails.send({
    ...envelope(opts.sender),
    to: opts.to,
    subject,
    html: wrap(`${body}
       <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'Open your dashboard')}</p>`),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

// A new message from their trainer. The BODY IS NOT INCLUDED, on purpose.
//
// Email lands in notification previews, gets forwarded, and sits in a mailbox the app does
// not control. A coaching conversation carries weights, injuries and bad weeks, and none of
// that belongs in a preview pane. The client taps through to read it behind their own login.
export async function sendMessageEmail(opts: {
  to: string
  /** The studio this is from — tenantSender(); null keeps the platform identity. */
  sender: TenantSender | null
  tenantName: string
  /** Set when the thread belongs to a family member — the guardian gets the email. */
  forName?: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const about = opts.forName ? ` about ${opts.forName}` : ''
  const { error } = await resend.emails.send({
    ...envelope(opts.sender),
    to: opts.to,
    subject: `New message from ${opts.tenantName}`,
    html: wrap(
      `<h2 style="margin:0 0 8px">You have a new message</h2>
       <p>${esc(opts.tenantName)} sent you a message${esc(about)}.</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard/messages`, 'Read it')}</p>
       <p style="color:#6b7280;font-size:13px">For your privacy, messages are only shown inside the app.</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

export async function sendCheckInReminderEmail(opts: {
  to: string
  /** The studio this is from — tenantSender(); null keeps the platform identity. */
  sender: TenantSender | null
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
    ...envelope(opts.sender),
    to: opts.to,
    subject: `${whose} ${opts.title} is due`,
    html: wrap(
      `<h2 style="margin:0 0 8px">${esc(opts.title)}</h2>
       <p>${esc(whose)} check-in with ${esc(opts.tenantName)} is due <strong>${esc(opts.dueText)}</strong>.</p>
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
  /** The studio this is from — tenantSender(); null keeps the platform identity. */
  sender: TenantSender | null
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
      ? `${esc(whose.toLowerCase() === 'your' ? "You've" : `${opts.forName} has`)} used all of the sessions`
      : `${esc(whose)} balance is down to <strong>${opts.balance} session${opts.balance === 1 ? '' : 's'}</strong>`
  const { error } = await resend.emails.send({
    ...envelope(opts.sender),
    to: opts.to,
    subject: opts.balance === 0 ? 'Out of sessions' : `${whose} sessions are running low`,
    html: wrap(
      `<h2 style="margin:0 0 8px">Time to top up</h2>
       <p>${count} with ${esc(opts.tenantName)}.</p>
       <p>Grab another package whenever you're ready — your schedule and history stay exactly as they are.</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'View packages')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

// --- mass email ---------------------------------------------------------------------------

export type BulkMessage = { to: string; subject: string; html: string }

/**
 * Send a batch of individually-addressed emails.
 *
 * One message per recipient, never a shared To/BCC: a coaching list is people who know each
 * other locally, and leaking the roster to itself would be a real breach of their privacy.
 *
 * Uses Resend's batch endpoint (100 per call) rather than a loop of single sends, because the
 * built-in mailer rate-limits at a couple of requests a second — a 60-client list sent one at
 * a time is a minute of sequential calls and the first timeout loses the rest. Returns per-
 * message outcomes so the caller can record what actually happened rather than what it hoped.
 */
export async function sendBulkEmail(
  messages: BulkMessage[],
  sender: TenantSender | null,
): Promise<{ sent: number; failed: number; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: 0, failed: messages.length, reason: 'RESEND_API_KEY not configured' }
  if (messages.length === 0) return { sent: 0, failed: 0 }

  let sent = 0
  let failed = 0
  let reason: string | undefined

  const BATCH = 100
  for (let i = 0; i < messages.length; i += BATCH) {
    const slice = messages.slice(i, i + BATCH)
    try {
      const { error } = await resend.batch.send(
        slice.map((m) => ({ ...envelope(sender), to: m.to, subject: m.subject, html: m.html })),
      )
      if (error) {
        failed += slice.length
        reason ??= error.message
      } else {
        sent += slice.length
      }
    } catch (e) {
      // A thrown batch is the whole slice lost, not the whole send — keep going so one bad
      // chunk doesn't silently drop everyone after it.
      failed += slice.length
      reason ??= e instanceof Error ? e.message : 'Send failed'
    }
  }

  return { sent, failed, reason }
}

/**
 * The trainer's own words, wrapped in the studio's shell, with the unsubscribe link that makes
 * this lawful to send.
 *
 * The body is plain text typed into a textarea and is ESCAPED before it reaches the HTML — a
 * trainer pasting "<3" or an ampersand must not produce broken markup in their clients'
 * inboxes, and nothing a composer types should become live markup in someone else's mail.
 */
export function massEmailHtml(opts: {
  body: string
  tenantName: string
  unsubscribeUrl: string
}): string {
  const escaped = esc(opts.body).replace(/\n/g, '<br />')

  return wrap(`
    <p style="white-space:pre-wrap">${escaped}</p>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0" />
    <p style="color:#6b7280;font-size:12px">
      You're receiving this because you train with ${esc(opts.tenantName)}.
      <a href="${opts.unsubscribeUrl}" style="color:#6b7280">Unsubscribe</a>
    </p>
  `)
}

export function unsubscribeUrl(token: string): string {
  return `${appUrl}/unsubscribe/${token}`
}

/** Welcome after buying a program: what they bought, and the way in. */
export async function sendProgramWelcomeEmail(opts: {
  to: string
  /** The studio this is from — tenantSender(); null keeps the platform identity. */
  sender: TenantSender | null
  tenantName: string
  programTitle: string
  signInUrl: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'RESEND_API_KEY not configured' }

  const { error } = await resend.emails.send({
    ...envelope(opts.sender),
    to: opts.to,
    subject: `Your ${opts.programTitle} is ready`,
    html: wrap(`
      <h2>Welcome to ${esc(opts.tenantName)}</h2>
      <p>Thanks for buying <strong>${esc(opts.programTitle)}</strong>. Your account is set up — this
         link signs you in, no password needed.</p>
      <p>${button(opts.signInUrl, 'Open my programme')}</p>
      <p style="color:#6b7280;font-size:13px">The link is single-use and expires. If it runs
         out, use "Forgot password" on the sign-in page to set one.</p>
    `),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

// --- session reminders ---------------------------------------------------------------------

// A confirmed session, while it can still be cancelled for free (20261026000001). When, where,
// and until when cancelling keeps the credit — never a note, a weight or an injury: this sits in
// an inbox preview. Exported so verify:reminders can read the words without sending anything.
export function sessionReminderHtml(opts: {
  tenantName: string
  /** "tomorrow" / "today" / "on Thursday", in studio time. */
  dayText: string
  /** "Tue, Oct 27, 6:00 PM ET" */
  whenText: string
  /** "6:00 PM today" — the end of free cancellation; null when the studio has no window. */
  freeUntilText: string | null
  locationName?: string | null
  /** Set when the session belongs to a family member — the guardian gets the email. */
  forName?: string
}): string {
  const whose = opts.forName ? `${esc(opts.forName)}'s` : 'Your'
  const where = opts.locationName?.trim() ? ` at <strong>${esc(opts.locationName.trim())}</strong>` : ''
  const cancel = opts.freeUntilText
    ? `Can't make it? Cancel in the app by <strong>${esc(opts.freeUntilText)}</strong> and the session
       credit comes back. After that, cancelling counts as a late cancellation.`
    : `Can't make it? Cancel in the app — open your dashboard and cancel the session there.`
  return wrap(
    `<h2 style="margin:0 0 8px">Session reminder</h2>
     <p>${whose} session with ${esc(opts.tenantName)} is ${esc(opts.dayText)}:
        <strong>${esc(opts.whenText)}</strong>${where}.</p>
     <p>${cancel}</p>
     <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'Open your dashboard')}</p>`,
  )
}

export async function sendSessionReminderEmail(opts: {
  to: string
  /** The studio this is from — tenantSender(); null keeps the platform identity. */
  sender: TenantSender | null
  subject: string
  tenantName: string
  dayText: string
  whenText: string
  freeUntilText: string | null
  locationName?: string | null
  forName?: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const { error } = await resend.emails.send({
    ...envelope(opts.sender),
    to: opts.to,
    subject: opts.subject,
    html: sessionReminderHtml(opts),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

// The trainer sent a package to one client (O22): it is waiting in the app, buyable even if it
// is not in the shop. To the client, or to the guardian of a family member, addressed about them.
export async function sendPackageOfferEmail(opts: {
  to: string
  sender: TenantSender | null
  tenantName: string
  packageName: string
  /** "10 sessions · $400.00" or "8 sessions a month · $320.00 a month". */
  detail: string
  forName?: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const forWhom = opts.forName ? ` for ${esc(opts.forName)}` : ''
  const { error } = await resend.emails.send({
    ...envelope(opts.sender),
    to: opts.to,
    subject: opts.forName ? `A package for ${opts.forName}` : 'A package from your trainer',
    html: wrap(
      `<h2 style="margin:0 0 8px">${esc(opts.packageName)}</h2>
       <p>${esc(opts.tenantName)} sent you this package${forWhom}: ${esc(opts.detail)}.</p>
       <p>It's waiting in the app — buy it whenever you're ready.</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard#buy`, 'View the package')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

// A progress report from the trainer (O31, 20261126000001). To the client, or to the guardian of a
// family member, from the studio. The report itself is in the app: an inbox is no place for
// someone's weight, so the email says only that it is there.
export async function sendProgressReportEmail(opts: {
  to: string
  sender: TenantSender | null
  tenantName: string
  periodText: string
  reportId: string
  forName?: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const whose = opts.forName ? `${esc(opts.forName)}'s` : 'your'
  const { error } = await resend.emails.send({
    ...envelope(opts.sender),
    to: opts.to,
    subject: opts.forName ? `${opts.forName}'s progress report` : 'Your progress report',
    html: wrap(
      `<h2 style="margin:0 0 8px">${opts.forName ? `${esc(opts.forName)}'s progress report` : 'Your progress report'}</h2>
       <p>${esc(opts.tenantName)} sent ${whose} progress report for ${esc(opts.periodText)}: workouts, strength and measurements.</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard/progress/${encodeURIComponent(opts.reportId)}`, 'See the report')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}

// The trainer moved a confirmed session to a new time (O24 c) that is still ahead. To the client,
// or to the guardian of a family member, addressed about them.
export async function sendBookingMovedEmail(opts: {
  to: string
  sender: TenantSender | null
  tenantName: string
  fromText: string
  toText: string
  forName?: string
}): Promise<{ sent: boolean; reason?: string }> {
  const resend = client()
  if (!resend) return { sent: false, reason: 'email not configured' }
  const { error } = await resend.emails.send({
    ...envelope(opts.sender),
    to: opts.to,
    subject: opts.forName ? `${opts.forName}'s session has moved` : 'Your session has moved',
    html: wrap(
      `<h2 style="margin:0 0 8px">Session moved</h2>
       <p>${esc(opts.tenantName)} has moved ${esc(opts.forName ? `${opts.forName}'s` : 'your')} session to
          <strong>${esc(opts.toText)}</strong>. It was ${esc(opts.fromText)}.</p>
       <p>Nothing to do: the same session, the same credit. If the new time doesn't work, cancel it in the app.</p>
       <p style="margin-top:16px">${button(`${appUrl}/dashboard`, 'View my sessions')}</p>`,
    ),
  })
  if (error) return { sent: false, reason: error.message }
  return { sent: true }
}
