import { createAdminClient } from '@/lib/supabase/admin'
import {
  sendBookingRequestEmail,
  sendBookingDecisionEmail,
  sendBookingCreatedEmail,
  sendMessageEmail,
  sendCheckInReminderEmail,
  sendLowCreditsEmail,
  sendPurchaseEmail,
  sendSessionReminderEmail,
  sendPackageOfferEmail,
  sendBookingMovedEmail,
  sendProgressReportEmail,
} from '@/lib/email'
import { sendPushToRecipients } from '@/lib/push'
import { sessionReminder } from '@/lib/session-reminder'
import { tenantSender } from '@/lib/tenant-sender'
import { workoutDoneBody, workoutDoneTitle, type DoneSet } from '@/lib/workout-done'
import { workoutReminder } from '@/lib/reminder-times'
import { programEndingNotice } from '@/lib/program-refresh'
import { packageDetail, sessionsText } from '@/lib/package-text'
import { reportNotice } from '@/lib/progress-report'
import { formatDateTime, STUDIO_TIME_ZONE } from '@/lib/utils'

// Times in emails are shown in the studio's local timezone (both locations are Eastern);
// revisit if tenants span timezones. Single source of truth in lib/utils.
const DEFAULT_TZ = STUDIO_TIME_ZONE

type Admin = ReturnType<typeof createAdminClient>

type Staff = { id: string; email: string | null }

// Every active owner/trainer/admin of a tenant, with their profile id (the notification
// recipient) alongside their address.
async function staff(admin: Admin, tenantId: string): Promise<Staff[]> {
  const { data: members } = await admin
    .from('tenant_members')
    .select('user_id')
    .eq('tenant_id', tenantId)
    .eq('status', 'active')
    .in('role', ['owner', 'trainer', 'admin'])
  const ids = (members ?? []).map((m) => m.user_id)
  if (ids.length === 0) return []
  const { data: profiles } = await admin.from('profiles').select('id, email').in('id', ids)
  return (profiles ?? []).map((p) => ({ id: p.id, email: p.email }))
}

const addresses = (people: Staff[]) => people.map((p) => p.email).filter((e): e is string => !!e)

type NotificationRow = {
  tenant_id: string
  recipient_id: string
  type: string
  title: string
  body?: string | null
  link?: string | null
  booking_id?: string | null
}

// Write in-app notifications, and fan the same content out as web push to whichever of the
// recipients' devices have subscribed. Service-role: the notifications table has no write
// policies, because content is server-authored. Best-effort like the emails beside it — a
// push failure must never keep the bell from getting its row, so the send is fire-and-swallow.
// Returns the in-app insert's error so a caller that is REPORTING the notification to a user
// ("Reminder sent.") can tell the truth. Every other caller fires this as a side effect of
// some other action and rightly ignores it — a failed bell must not break a booking.
async function pushInApp(admin: Admin, rows: NotificationRow[]): Promise<{ error?: string }> {
  if (rows.length === 0) return {}
  const { error } = await admin
    .from('notifications')
    .insert(rows.map((r) => ({ link: '/dashboard', ...r })))
  if (error) return { error: error.message }

  try {
    await sendPushToRecipients(
      admin,
      rows.map((r) => ({
        recipient_id: r.recipient_id,
        payload: {
          title: r.title,
          body: r.body,
          link: r.link ?? '/dashboard',
          // Collapse repeats about the same kind of event into one OS notification.
          tag: r.type,
        },
      })),
    )
  } catch {
    // Push is a side channel; the in-app row above is the source of truth.
  }
  return {}
}

// Who actually sees a client's notification. A dependent has no login, so anything
// addressed to them surfaces on their guardian's bell instead.
async function notifyTarget(admin: Admin, clientId: string): Promise<string> {
  const { data } = await admin
    .from('profiles')
    .select('auth_user_id, managed_by')
    .eq('id', clientId)
    .maybeSingle()
  if (!data?.auth_user_id && data?.managed_by) return data.managed_by
  return clientId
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
    const [clientName, people] = await Promise.all([
      clientDisplayName(admin, params.clientId),
      staff(admin, params.tenantId),
    ])
    if (people.length === 0) return

    const lines = params.startsAts.map((s) => formatDateTime(s, DEFAULT_TZ) + ' ET')
    const n = params.startsAts.length
    await Promise.all([
      pushInApp(
        admin,
        people.map((p) => ({
          tenant_id: params.tenantId,
          recipient_id: p.id,
          type: 'booking_requested',
          title: `${clientName} requested ${n} session${n === 1 ? '' : 's'}`,
          body: lines.join(' · '),
        })),
      ),
      ...addresses(people).map((to) => sendBookingRequestEmail({ to, clientName, lines })),
    ])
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
  /** True for a recurring cycle rather than a first/one-off purchase. */
  renewal?: boolean
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [clientName, people, { data: pkg }] = await Promise.all([
      clientDisplayName(admin, params.clientId),
      staff(admin, params.tenantId),
      params.packageId
        ? admin.from('packages').select('name').eq('id', params.packageId).maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    if (people.length === 0) return

    const amountText =
      params.amountCents == null
        ? ''
        : new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: (params.currency ?? 'usd').toUpperCase(),
          }).format(params.amountCents / 100)

    const packageName = pkg?.name ?? sessionsText(params.sessions)
    await Promise.all([
      pushInApp(
        admin,
        people.map((p) => ({
          tenant_id: params.tenantId,
          recipient_id: p.id,
          type: params.renewal ? 'subscription_renewed' : 'package_purchased',
          title: params.renewal
            ? `${clientName}'s subscription renewed`
            : `${clientName} bought ${packageName}`,
          body: `${sessionsText(params.sessions)}${amountText ? ` · ${amountText}` : ''}`,
        })),
      ),
      ...addresses(people).map((to) =>
        sendPurchaseEmail({
          to,
          clientName,
          packageName,
          sessions: params.sessions,
          amountText,
        }),
      ),
    ])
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
    const [sender, { data: client }] = await Promise.all([
      tenantSender(admin, params.tenantId),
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
    const whenText = formatDateTime(params.startsAt, DEFAULT_TZ) + ' ET'
    const verb = params.approved ? 'confirmed' : 'declined'
    const title = forName ? `${forName}'s session ${verb}` : `Session ${verb}`

    await Promise.all([
      pushInApp(admin, [
        {
          tenant_id: params.tenantId,
          recipient_id: await notifyTarget(admin, params.clientId),
          type: params.approved ? 'booking_approved' : 'booking_declined',
          title,
          body: params.approved
            ? whenText
            : `${whenText} — your credit has been restored`,
        },
      ]),
      // The email needs an address; the in-app notification above does not, so a
      // dependent with no guardian email still gets one.
      to
        ? sendBookingDecisionEmail({
            to,
            sender,
            tenantName: sender.name ?? 'your studio',
            whenText,
            approved: params.approved,
            forName,
          })
        : Promise.resolve(),
    ])
  } catch {
    // ignore
  }
}

// One session was cancelled. Tell the other side, in-app and push, and say whether the credit
// came back, because that is the part either of them will go and check.
//
//   staff cancelled  -> the client, or the guardian of a family member
//   client cancelled -> every active staff member, like a booking request
//
// "Staff" is the test cancel_booking applies (an active owner, trainer or admin of the tenant),
// so the two agree about whose cancel it was. Nobody is told about their own cancel. The reason
// is never sent: this lands on lock screens, and the time and who cancelled are enough.
export async function notifyBookingCancelled(params: {
  tenantId: string
  bookingId: string
  clientId: string
  startsAt: string
  /** bookings.cancelled_by — the profile that cancelled. */
  cancelledBy: string | null
  /** What cancel_booking wrote to the ledger; null when that could not be read. */
  creditReturned: boolean | null
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const people = await staff(admin, params.tenantId)
    const whenText = formatDateTime(params.startsAt, DEFAULT_TZ) + ' ET'
    const byStaff = !!params.cancelledBy && people.some((p) => p.id === params.cancelledBy)

    if (byStaff) {
      const [{ data: client }, target] = await Promise.all([
        admin
          .from('profiles')
          .select('full_name, auth_user_id, managed_by')
          .eq('id', params.clientId)
          .maybeSingle(),
        notifyTarget(admin, params.clientId),
      ])
      if (target === params.cancelledBy) return
      // A family member has no login, so their guardian is told — about them, by name.
      const forName =
        !client?.auth_user_id && client?.managed_by ? client.full_name || 'your family member' : null
      const credit =
        params.creditReturned === null
          ? ''
          : params.creditReturned
            ? ' — your credit has been restored'
            : ' — the credit was not returned'
      await pushInApp(admin, [
        {
          tenant_id: params.tenantId,
          recipient_id: target,
          type: 'booking_cancelled',
          booking_id: params.bookingId,
          title: forName
            ? `Your trainer cancelled ${forName}'s session`
            : 'Your trainer cancelled your session',
          body: whenText + credit,
        },
      ])
      return
    }

    if (people.length === 0) return
    // A guardian cancelling for a family member is named, along with whose session it was.
    const [clientName, actorName] = await Promise.all([
      clientDisplayName(admin, params.clientId),
      params.cancelledBy && params.cancelledBy !== params.clientId
        ? clientDisplayName(admin, params.cancelledBy)
        : Promise.resolve(null),
    ])
    const credit =
      params.creditReturned === null
        ? ''
        : params.creditReturned
          ? ' — credit returned'
          : ' — late cancellation, credit not returned'
    await pushInApp(
      admin,
      people.map((p) => ({
        tenant_id: params.tenantId,
        recipient_id: p.id,
        type: 'booking_cancelled',
        booking_id: params.bookingId,
        title: actorName
          ? `${actorName} cancelled ${clientName}'s session`
          : `${clientName} cancelled a session`,
        body: whenText + credit,
      })),
    )
  } catch {
    // Best-effort, like every notification here: the cancel itself is already committed.
  }
}

// The trainer booked a client in. Same delivery shape as notifyBookingDecision — in-app
// always, email when there is an inbox, guardian's inbox for a dependent — but different
// words, because this is news rather than an answer. The client did not ask for this
// session, so telling them it was "confirmed" would send them hunting for a request they
// never made.
export async function notifyBookingCreated(params: {
  tenantId: string
  clientId: string
  startsAt: string
  /** A weekly series (O5): one message for the lot, not one per week. */
  series?: { slot: string; count: number; span: string }
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [sender, { data: client }] = await Promise.all([
      tenantSender(admin, params.tenantId),
      admin
        .from('profiles')
        .select('full_name, email, managed_by')
        .eq('id', params.clientId)
        .maybeSingle(),
    ])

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
    const whenText = formatDateTime(params.startsAt, DEFAULT_TZ) + ' ET'
    const s = params.series
    const sessions = s ? `${s.count} session${s.count === 1 ? '' : 's'}` : ''

    await Promise.all([
      pushInApp(admin, [
        {
          tenant_id: params.tenantId,
          recipient_id: await notifyTarget(admin, params.clientId),
          type: 'booking_created',
          title: s
            ? forName
              ? `${forName} has weekly sessions booked`
              : 'Your trainer booked your weekly sessions'
            : forName
              ? `${forName} has a session booked`
              : 'Your trainer booked you in',
          body: s ? `${s.slot} ET · ${sessions}, ${s.span}` : whenText,
        },
      ]),
      to
        ? sendBookingCreatedEmail({
            to,
            sender,
            tenantName: sender.name ?? 'your studio',
            whenText,
            forName,
            series: s ? { slotText: `${s.slot} ET`, count: s.count, span: s.span } : undefined,
          })
        : Promise.resolve(),
    ])
  } catch {
    // ignore
  }
}

// The trainer stopped a client's weekly sessions (O5). In-app and push only, like the rest of
// the booking changes a client did not ask for — but it says how many sessions came off their
// calendar, because that is what they will notice.
export async function notifySeriesStopped(params: {
  tenantId: string
  clientId: string
  slot: string
  cancelled: number
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data: client } = await admin
      .from('profiles')
      .select('full_name, auth_user_id, managed_by')
      .eq('id', params.clientId)
      .maybeSingle()
    const forName = !client?.auth_user_id && client?.managed_by ? client.full_name || 'Your family member' : null
    const n = params.cancelled
    await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: await notifyTarget(admin, params.clientId),
        type: 'booking_cancelled',
        title: forName ? `${forName}'s weekly sessions were stopped` : 'Your weekly sessions were stopped',
        body:
          n > 0
            ? `${params.slot} ET · ${n} upcoming session${n === 1 ? '' : 's'} cancelled, credit${n === 1 ? '' : 's'} returned`
            : `${params.slot} ET`,
      },
    ])
  } catch {
    // ignore
  }
}

/**
 * Someone sent a message. Tell the other side.
 *
 * Client -> staff: in-app + push to every staff member, like a booking request. A client
 * message is someone waiting on an answer.
 *
 * Staff -> client: in-app + push to the client (or their guardian, for a dependent), and an
 * EMAIL — but only when this is the only unread staff message in the thread. Push does not
 * reach an iPhone that has not installed the app, so without email a client who never opens
 * the app would never learn their trainer replied. With it unguarded, five quick messages
 * would be five emails. One is enough to bring them in; the rest are waiting when they arrive.
 *
 * The message TEXT goes nowhere but the app. Push lands on a lock screen and email in
 * notification previews, and coaching carries weights, injuries and bad weeks.
 */
export async function notifyMessage(params: {
  tenantId: string
  clientId: string
  authorId: string
  fromStaff: boolean
  body: string
}): Promise<void> {
  try {
    const admin = createAdminClient()

    if (!params.fromStaff) {
      const [who, people] = await Promise.all([
        clientDisplayName(admin, params.authorId),
        staff(admin, params.tenantId),
      ])
      if (people.length === 0) return
      await pushInApp(
        admin,
        people.map((p) => ({
          tenant_id: params.tenantId,
          recipient_id: p.id,
          type: 'message_received',
          title: `${who} sent you a message`,
          body: null,
          link: `/dashboard/messages/${params.clientId}`,
        })),
      )
      return
    }

    const [sender, { data: client }, { count: unread }] = await Promise.all([
      tenantSender(admin, params.tenantId),
      admin
        .from('profiles')
        .select('full_name, email, managed_by')
        .eq('id', params.clientId)
        .maybeSingle(),
      admin
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', params.tenantId)
        .eq('client_id', params.clientId)
        .eq('from_staff', true)
        .is('read_at', null),
    ])
    const tenantName = sender.name ?? 'your trainer'

    let to = client?.email ?? null
    let forName: string | undefined
    if (!to && client?.managed_by) {
      const { data: guardian } = await admin
        .from('profiles')
        .select('email')
        .eq('id', client.managed_by)
        .maybeSingle()
      to = guardian?.email ?? null
      forName = client.full_name || 'your family member'
    }

    await Promise.all([
      pushInApp(admin, [
        {
          tenant_id: params.tenantId,
          recipient_id: await notifyTarget(admin, params.clientId),
          type: 'message_received',
          title: forName ? `New message about ${forName}` : `New message from ${tenantName}`,
          body: null,
          link: '/dashboard/messages',
        },
      ]),
      // `unread` includes the message just sent, so 1 means "this is the first one waiting".
      to && (unread ?? 0) <= 1
        ? sendMessageEmail({ to, sender, tenantName, forName })
        : Promise.resolve(),
    ])
  } catch {
    // Notifications are best-effort; the message itself is already committed.
  }
}

// A client submitted a check-in. Check-ins are the client's #1 want precisely because the
// trainer answers them, so the trainer learning about it promptly is the whole product.
export async function notifyCheckInSubmitted(params: {
  tenantId: string
  clientId: string
  checkInId: string
  title: string
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [clientName, people] = await Promise.all([
      clientDisplayName(admin, params.clientId),
      staff(admin, params.tenantId),
    ])
    if (people.length === 0) return

    await pushInApp(
      admin,
      people.map((p) => ({
        tenant_id: params.tenantId,
        recipient_id: p.id,
        type: 'check_in_submitted',
        title: `${clientName} submitted a check-in`,
        body: params.title,
        link: `/dashboard/check-ins/${params.checkInId}`,
      })),
    )
  } catch {
    // ignore
  }
}

// A client sent a form-check video. Same shape as a check-in submission: the trainer's
// half of an async loop only works if he learns it is waiting.
export async function notifyFormVideoSubmitted(params: {
  tenantId: string
  clientId: string
  assignmentId: string
  exerciseName: string
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [clientName, people] = await Promise.all([
      clientDisplayName(admin, params.clientId),
      staff(admin, params.tenantId),
    ])
    if (people.length === 0) return

    await pushInApp(
      admin,
      people.map((p) => ({
        tenant_id: params.tenantId,
        recipient_id: p.id,
        type: 'form_video_submitted',
        title: `${clientName} sent a form check`,
        body: params.exerciseName,
        link: `/dashboard/workouts/${params.assignmentId}`,
      })),
    )
  } catch {
    // ignore
  }
}

// The trainer critiqued it. Through notifyTarget, so a dependent's feedback reaches the
// guardian whose phone actually has the app on it.
export async function notifyFormVideoReviewed(params: {
  tenantId: string
  clientId: string
  assignmentId: string
  exerciseName: string
}): Promise<void> {
  try {
    const admin = createAdminClient()
    await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: await notifyTarget(admin, params.clientId),
        type: 'form_video_reviewed',
        title: 'Your trainer reviewed your form',
        body: params.exerciseName,
        link: `/dashboard/workouts/${params.assignmentId}`,
      },
    ])
  } catch {
    // ignore
  }
}

// The trainer replied. Routed through notifyTarget so a dependent's reply lands on their
// guardian's bell rather than an inbox nobody can open.
export async function notifyCheckInReply(params: {
  tenantId: string
  clientId: string
  checkInId: string
  title: string
}): Promise<void> {
  try {
    const admin = createAdminClient()
    await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: await notifyTarget(admin, params.clientId),
        type: 'check_in_reply',
        title: 'Your trainer replied to your check-in',
        body: params.title,
        link: `/dashboard/check-ins/${params.checkInId}`,
      },
    ])
  } catch {
    // ignore
  }
}

// Remind a client their check-in is due — in-app bell and email.
//
// Routed through notifyTarget so a dependent's reminder reaches their guardian's inbox
// rather than an account with no login. Best-effort like every other notification: the
// caller has already marked the reminder claimed, so a bounced email must not throw.
export async function notifyCheckInDue(params: {
  tenantId: string
  clientId: string
  checkInId: string
  title: string
  dueText: string
}): Promise<{ emailed: boolean }> {
  try {
    const admin = createAdminClient()
    const [sender, { data: client }, target] = await Promise.all([
      tenantSender(admin, params.tenantId),
      admin
        .from('profiles')
        .select('full_name, email, managed_by')
        .eq('id', params.clientId)
        .maybeSingle(),
      notifyTarget(admin, params.clientId),
    ])

    await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: target,
        type: 'check_in_due',
        title: `${params.title} is due`,
        body: params.dueText,
        link: `/dashboard/check-ins/${params.checkInId}`,
      },
    ])

    // A dependent has no inbox of their own — fall back to the guardian, addressed on
    // their behalf so the email isn't confusing.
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
    if (!to) return { emailed: false }

    const res = await sendCheckInReminderEmail({
      to,
      sender,
      tenantName: sender.name ?? 'your trainer',
      title: params.title,
      dueText: params.dueText,
      checkInId: params.checkInId,
      forName,
    })
    return { emailed: res.sent }
  } catch {
    return { emailed: false }
  }
}

// A subscription payment failed. Both sides need to know: the client to fix their card,
// the trainer because credits will stop arriving.
export async function notifySubscriptionPaymentFailed(params: {
  tenantId: string
  clientId: string
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [clientName, people, target] = await Promise.all([
      clientDisplayName(admin, params.clientId),
      staff(admin, params.tenantId),
      notifyTarget(admin, params.clientId),
    ])
    await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: target,
        type: 'subscription_payment_failed',
        title: 'Subscription payment failed',
        body: 'Update your payment method to keep your sessions coming.',
      },
      ...people.map((p) => ({
        tenant_id: params.tenantId,
        recipient_id: p.id,
        type: 'subscription_payment_failed',
        title: `${clientName}'s subscription payment failed`,
        body: 'Their credits will stop until the payment succeeds.',
      })),
    ])
  } catch {
    // ignore
  }
}

// The trainer tapped Remind on the renewal radar. In-app bell + email + push, routed through
// notifyTarget so a dependent's reminder reaches the guardian who can actually buy sessions.
//
// The `credits_low` row is also the record of the nudge: the radar reads it back to show
// "Reminded 2d ago" and to stop the same client being chased twice in a week.
export async function notifyLowCredits(params: {
  tenantId: string
  clientId: string
  balance: number
}): Promise<{ error?: string }> {
  try {
    const admin = createAdminClient()
    const [sender, { data: client }, target] = await Promise.all([
      tenantSender(admin, params.tenantId),
      admin
        .from('profiles')
        .select('full_name, email, managed_by')
        .eq('id', params.clientId)
        .maybeSingle(),
      notifyTarget(admin, params.clientId),
    ])

    // Unlike every other notify* helper this one backs a button whose entire job is to say
    // "sent", so a swallowed failure would be a lie to the trainer AND silence to the client.
    const { error } = await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: target,
        type: 'credits_low',
        title: params.balance === 0 ? 'You are out of sessions' : 'Your sessions are running low',
        body:
          params.balance === 0
            ? 'Top up whenever you are ready to book again.'
            : `${params.balance} session${params.balance === 1 ? '' : 's'} left.`,
      },
    ])
    if (error) return { error }

    // A dependent has no inbox of their own — fall back to the guardian, addressed on their
    // behalf so the email is not confusing.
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
    if (to) {
      await sendLowCreditsEmail({
        to,
        sender,
        tenantName: sender.name ?? 'your trainer',
        balance: params.balance,
        forName,
      })
    }
    return {}
  } catch (e) {
    // Still never throws into the trainer's tap — but it reports, so the button can't claim
    // a reminder was sent when nothing was written.
    return { error: e instanceof Error ? e.message : 'Could not send the reminder.' }
  }
}

// The day before a confirmed session (20261026000001). The cron has already claimed and marked
// the booking, so this is best-effort like every other notify* here: a bounced email must not
// throw, and it is never retried — a missing reminder is better than a doubled one.
//
// In-app and push to notifyTarget, so a dependent's reminder lands on the guardian's phone;
// email to the client, or to the guardian, addressed about the family member by name.
export async function notifySessionReminder(params: {
  tenantId: string
  clientId: string
  bookingId: string
  startsAt: string
  locationName: string | null
  /** When free cancellation ends, from the claim (`starts_at - window`). */
  freeUntil: string | null
}): Promise<{ emailed: boolean }> {
  try {
    const admin = createAdminClient()
    const [{ data: tenant }, { data: client }, target, sender] = await Promise.all([
      admin.from('tenants').select('name').eq('id', params.tenantId).maybeSingle(),
      admin
        .from('profiles')
        .select('full_name, email, auth_user_id, managed_by')
        .eq('id', params.clientId)
        .maybeSingle(),
      notifyTarget(admin, params.clientId),
      tenantSender(admin, params.tenantId),
    ])

    // The bell goes where notifyTarget sends it: a family member has no login, so their
    // guardian's phone is reminded — about them, by name.
    const bellFor =
      !client?.auth_user_id && client?.managed_by ? client.full_name || 'Your family member' : undefined
    // The email follows the other booking emails: the client's own inbox when there is one,
    // else the guardian's, addressed on the family member's behalf.
    let to = client?.email ?? null
    let mailFor: string | undefined
    if (!to && client?.managed_by) {
      const { data: guardian } = await admin
        .from('profiles')
        .select('email')
        .eq('id', client.managed_by)
        .maybeSingle()
      to = guardian?.email ?? null
      mailFor = client.full_name || 'Your family member'
    }

    const now = new Date()
    const bell = sessionReminder({
      startsAt: params.startsAt,
      now,
      locationName: params.locationName,
      forName: bellFor,
      freeUntil: params.freeUntil,
    })
    await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: target,
        type: 'session_reminder',
        booking_id: params.bookingId,
        title: bell.title,
        body: bell.body,
      },
    ])
    if (!to) return { emailed: false }

    const mail = sessionReminder({
      startsAt: params.startsAt,
      now,
      locationName: params.locationName,
      forName: mailFor,
      freeUntil: params.freeUntil,
    })
    const res = await sendSessionReminderEmail({
      to,
      sender,
      subject: mail.title,
      tenantName: tenant?.name ?? 'your trainer',
      dayText: mail.dayText,
      whenText: mail.whenText,
      freeUntilText: mail.freeUntilText,
      locationName: params.locationName,
      forName: mailFor,
    })
    return { emailed: res.sent }
  } catch {
    return { emailed: false }
  }
}

// A client finished a workout (O21). Every active staff member hears it in-app and by push —
// the same reach as a check-in submission. No email: this is news, not something to act on, and
// a busy roster would bury his inbox (whether it should become a daily digest is his call).
// Who, which workout, how long, how many sets; never a weight or the note they typed.
export async function notifyWorkoutCompleted(params: {
  tenantId: string
  clientId: string
  assignmentId: string
  title: string
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [clientName, people, { data: sets }] = await Promise.all([
      clientDisplayName(admin, params.clientId),
      staff(admin, params.tenantId),
      admin.from('logged_sets').select('performed_at, completed').eq('assignment_id', params.assignmentId),
    ])
    if (people.length === 0) return
    await pushInApp(
      admin,
      people.map((p) => ({
        tenant_id: params.tenantId,
        recipient_id: p.id,
        type: 'workout_completed',
        title: workoutDoneTitle(clientName, params.title),
        body: workoutDoneBody((sets ?? []) as DoneSet[]),
        link: `/dashboard/workouts/${params.assignmentId}`,
      })),
    )
  } catch {
    // ignore
  }
}

// A client's current block runs out within a week (O26, 20261124000001): the trainer is told
// once per block, in-app and on their phone, so the next block is written before the last one
// ends. No email — this is the studio's own planning, not something a client did.
export async function notifyProgramEnding(params: {
  tenantId: string
  clientId: string
  programTitle: string
  endsOn: string
  today: string
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [clientName, people] = await Promise.all([clientDisplayName(admin, params.clientId), staff(admin, params.tenantId)])
    if (people.length === 0) return
    const { title, body } = programEndingNotice(clientName, params.programTitle, params.endsOn, params.today)
    await pushInApp(
      admin,
      people.map((p) => ({
        tenant_id: params.tenantId,
        recipient_id: p.id,
        type: 'program_ending',
        title,
        body,
        link: `/dashboard/clients/${params.clientId}#training`,
      })),
    )
  } catch {
    // ignore
  }
}

// The trainer sent one client a package (O22, 20261107000003). In-app and push to notifyTarget,
// so a family member's lands on the guardian's phone; email to the client, or to the guardian,
// addressed about the family member by name. Like the low-credits reminder this backs a button
// whose job is to say "sent", so a failure to write the notice is reported, not swallowed.
export async function notifyPackageOffer(params: {
  tenantId: string
  clientId: string
  packageId: string
}): Promise<{ error?: string }> {
  try {
    const admin = createAdminClient()
    const [sender, { data: client }, { data: pkg }, target] = await Promise.all([
      tenantSender(admin, params.tenantId),
      admin.from('profiles').select('full_name, email, managed_by').eq('id', params.clientId).maybeSingle(),
      admin
        .from('packages')
        .select('name, kind, session_count, price_cents, currency, interval')
        .eq('id', params.packageId)
        .maybeSingle(),
      notifyTarget(admin, params.clientId),
    ])
    if (!pkg) return { error: 'That package no longer exists.' }

    const detail = packageDetail(pkg)
    const tenantName = sender.name ?? 'Your trainer'
    const forName = target !== params.clientId ? client?.full_name || 'your family member' : undefined
    const { error } = await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: target,
        type: 'package_offered',
        // Short: a phone's Activity row and a lock screen cut a title at about thirty characters,
        // and "Untapped Potential Performance sen…" lost the one thing that mattered. The package
        // goes in the body, which is shown whole.
        title: forName ? `A package for ${forName}` : 'A package from your trainer',
        body: `${pkg.name} · ${detail}. Tap to see it.`,
        link: '/dashboard#buy',
      },
    ])
    if (error) return { error }

    let to = client?.email ?? null
    if (!to && client?.managed_by) {
      const { data: guardian } = await admin.from('profiles').select('email').eq('id', client.managed_by).maybeSingle()
      to = guardian?.email ?? null
    }
    if (to) {
      await sendPackageOfferEmail({ to, sender, tenantName, packageName: pkg.name, detail, forName })
    }
    return {}
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Could not send it.' }
  }
}


// The trainer sent a progress report (O31, 20261126000001). In-app and push to notifyTarget, so a
// family member's lands on the guardian's phone; email to the client, or the guardian, from the
// studio. Backs a Send button whose job is to say "sent", so a failed notice is reported.
export async function notifyProgressReport(params: {
  tenantId: string
  clientId: string
  reportId: string
  periodText: string
}): Promise<{ error?: string }> {
  try {
    const admin = createAdminClient()
    const [sender, { data: client }, target] = await Promise.all([
      tenantSender(admin, params.tenantId),
      admin.from('profiles').select('full_name, email, managed_by').eq('id', params.clientId).maybeSingle(),
      notifyTarget(admin, params.clientId),
    ])
    const tenantName = sender.name ?? 'Your trainer'
    const forName = target !== params.clientId ? client?.full_name || 'your family member' : undefined
    const { title, body } = reportNotice(params.periodText, tenantName, forName)
    const { error } = await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: target,
        type: 'progress_report',
        title,
        body,
        link: `/dashboard/progress/${params.reportId}`,
      },
    ])
    if (error) return { error }

    let to = client?.email ?? null
    if (!to && client?.managed_by) {
      const { data: guardian } = await admin.from('profiles').select('email').eq('id', client.managed_by).maybeSingle()
      to = guardian?.email ?? null
    }
    if (to) {
      await sendProgressReportEmail({ to, sender, tenantName, periodText: params.periodText, reportId: params.reportId, forName })
    }
    return {}
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Could not send it.' }
  }
}

// The morning a workout is due (O20c, 20261107000004). The cron has already claimed it — once,
// inside his window — so this is best-effort: in-app and push to notifyTarget, so a family
// member's lands on the guardian's phone. No email: a daily reminder in an inbox is noise.
export async function notifyWorkoutReminder(params: {
  tenantId: string
  clientId: string
  assignmentId: string
  title: string
}): Promise<{ error?: string }> {
  try {
    const admin = createAdminClient()
    const target = await notifyTarget(admin, params.clientId)
    let forName: string | undefined
    if (target !== params.clientId) {
      const { data: kid } = await admin.from('profiles').select('full_name').eq('id', params.clientId).maybeSingle()
      forName = kid?.full_name || 'Your family member'
    }
    const words = workoutReminder(params.title, forName)
    return await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: target,
        type: 'workout_reminder',
        title: words.title,
        body: words.body,
        link: `/dashboard/workouts/${params.assignmentId}`,
      },
    ])
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Could not send it.' }
  }
}

// A session the trainer logged after it happened (O24 b). It used a credit, so the client hears
// of it — quietly: in-app and push, no email. To notifyTarget, so a family member's reaches the
// guardian.
export async function notifySessionRecorded(params: { tenantId: string; clientId: string; startsAt: string }): Promise<void> {
  try {
    const admin = createAdminClient()
    const target = await notifyTarget(admin, params.clientId)
    let forName: string | undefined
    if (target !== params.clientId) {
      const { data: kid } = await admin.from('profiles').select('full_name').eq('id', params.clientId).maybeSingle()
      forName = kid?.full_name || 'your family member'
    }
    await pushInApp(admin, [
      {
        tenant_id: params.tenantId,
        recipient_id: target,
        type: 'session_recorded',
        title: forName ? `A session for ${forName} was logged` : 'Your trainer logged a session',
        body: `${formatDateTime(params.startsAt, DEFAULT_TZ)} ET · 1 credit used`,
      },
    ])
  } catch {
    // ignore
  }
}

// The trainer moved a confirmed session (O24 c) to a time still ahead: in-app, push and email, like
// a booking — the client has to know where to be. A move into the past is bookkeeping (when it
// really happened) and tells nobody; the caller decides that.
export async function notifyBookingMoved(params: {
  tenantId: string
  clientId: string
  fromIso: string
  toIso: string
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const [sender, { data: client }, target] = await Promise.all([
      tenantSender(admin, params.tenantId),
      admin.from('profiles').select('full_name, email, managed_by').eq('id', params.clientId).maybeSingle(),
      notifyTarget(admin, params.clientId),
    ])
    let to = client?.email ?? null
    let forName: string | undefined
    if (!to && client?.managed_by) {
      const { data: guardian } = await admin.from('profiles').select('email').eq('id', client.managed_by).maybeSingle()
      to = guardian?.email ?? null
      forName = client.full_name || 'Your family member'
    }
    const toText = `${formatDateTime(params.toIso, DEFAULT_TZ)} ET`
    const fromText = `${formatDateTime(params.fromIso, DEFAULT_TZ)} ET`
    await Promise.all([
      pushInApp(admin, [
        {
          tenant_id: params.tenantId,
          recipient_id: target,
          type: 'booking_moved',
          title: forName ? `${forName}'s session moved` : 'Your trainer moved your session',
          body: `Now ${toText} (was ${fromText})`,
        },
      ]),
      to
        ? sendBookingMovedEmail({ to, sender, tenantName: sender.name ?? 'your studio', fromText, toText, forName })
        : Promise.resolve(),
    ])
  } catch {
    // ignore
  }
}
