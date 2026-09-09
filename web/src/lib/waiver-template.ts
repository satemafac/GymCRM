// A starting point for the trainer's client agreement, prefilled into the editor when none
// exists yet.
//
// It is a DRAFT, not legal advice — the UI says so next to the field, and it should be read
// by someone qualified before it binds anyone. It is here because a blank textarea labelled
// "agreement" is a request nobody acts on, and because the session-expiry paragraph is the
// one the trainer specifically asked for after a client came back ten months later expecting
// sessions bought in October to still be live.
//
// Substitutions, all resolved when the draft is offered:
//   {{business}}     the tenant's name
//   {{cancelWindow}} the cancellation window from Policies, in words ("24 hours")
//   {{validity}}     the credit validity from Policies, in words ("90 days")
//
// The two numbers are interpolated rather than written into the prose on purpose. They are
// settings the trainer owns (go-live 1.3 and 1.3c), and a document that says "90 days" while
// Policies says 120 is worse than one that says nothing — it is a term the client agreed to
// that the app does not honour.
//
// Each paragraph is ONE line on purpose. /waiver renders this with `whitespace-pre-wrap`, so
// every newline here becomes a line break on the page — source wrapped at ~90 characters for
// readability came out as ragged mid-sentence breaks on a 375px phone. Blank lines separate
// paragraphs and a heading keeps its own line; everything else must wrap in the browser.
export const WAIVER_TEMPLATE = `Assumption of risk
Physical training carries risk of injury. I confirm I am participating voluntarily, that I am physically able to take part, and that I have disclosed any injury, illness, medication or condition that could affect my safety during training.

Medical clearance
I have consulted a doctor if I have any reason to, and I will stop and tell my trainer immediately if I feel unwell, faint, short of breath or in pain during a session.

Release of liability
To the extent permitted by law, I release {{business}} and its trainers from liability for injury, loss or damage arising from my participation, except where caused by negligence.

Session credits and expiry
Sessions bought as a one-off package expire {{validity}} after purchase. If you are on a monthly membership, your sessions do not expire while that membership is active — if it is cancelled or lapses, any sessions you still have left expire {{validity}} from that date. Expired sessions are not refundable and are not reinstated. You will see your expiry date in the app, and you'll be reminded before it arrives.

Cancellations and no-shows
Cancel more than {{cancelWindow}} before a session and the session credit is returned to you. Cancel later than that, or miss the session without telling anyone, and the credit is used.

Payment
Payments are non-refundable except where required by law.

Media
Photos or video I submit for form review are used to coach me and are not shared publicly without my permission.

By continuing, I confirm I have read and agree to the above.`

/** "24 hours", "1 hour", "48 hours" — the cancellation window as the agreement should read it. */
function hoursInWords(hours: number): string {
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}`
}

/** "90 days", "1 day". */
function daysInWords(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`
}

/**
 * The document's title, derived from the tenant.
 *
 * Terrence suggested "Untapped Potential Client Membership Agreement". We take the shape and
 * not the string: this platform is multi-tenant, and a title hardcoded to one facility is the
 * kind of assumption that gets discovered on somebody else's screen.
 */
export function agreementTitle(businessName: string): string {
  const name = businessName?.trim()
  return name ? `${name} Client Membership Agreement` : 'Client Membership Agreement'
}

export function waiverDraft(
  businessName: string,
  policies: { cancellationWindowHours: number; creditValidityDays: number },
): string {
  return WAIVER_TEMPLATE.replaceAll('{{business}}', businessName || 'the business')
    .replaceAll('{{cancelWindow}}', hoursInWords(policies.cancellationWindowHours))
    .replaceAll('{{validity}}', daysInWords(policies.creditValidityDays))
}
