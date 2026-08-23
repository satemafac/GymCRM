// A starting point for the trainer's waiver, prefilled into the editor when none exists yet.
//
// It is a DRAFT, not legal advice — the UI says so next to the field, and it should be read
// by someone qualified before it binds anyone. It is here because a blank textarea labelled
// "waiver" is a request nobody acts on, and because the session-expiry paragraph is the one
// the trainer specifically asked for after a client came back ten months later expecting
// sessions bought in October to still be live.
//
// {{business}} is substituted with the tenant name when the draft is offered.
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
Sessions bought as a one-off package expire 90 days after purchase. If you are on a monthly membership, your sessions do not expire while that membership is active — if it is cancelled or lapses, any sessions you still have left expire 90 days from that date. Expired sessions are not refundable and are not reinstated. You will see your expiry date in the app, and you'll be reminded before it arrives.

Cancellations and no-shows
Sessions cancelled inside the cancellation window, and missed sessions, use the credit.

Payment
Payments are non-refundable except where required by law.

Media
Photos or video I submit for form review are used to coach me and are not shared publicly without my permission.

By continuing, I confirm I have read and agree to the above.`

export function waiverDraft(businessName: string): string {
  return WAIVER_TEMPLATE.replaceAll('{{business}}', businessName || 'the business')
}
