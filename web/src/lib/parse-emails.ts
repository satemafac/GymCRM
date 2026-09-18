/**
 * Turning a pasted blob into email addresses.
 *
 * Lives on its own because it is the part of bulk invites most likely to be wrong and the
 * part hardest to check in a browser: a trainer pastes from wherever his list happens to
 * live, and every source formats it differently.
 *
 *   a spreadsheet column      -> newlines
 *   a mail client's To: field -> "Dean Smith <dean@x.com>, sarah@x.com"
 *   a text message            -> spaces
 *   a CSV                     -> commas, sometimes quoted
 *
 * Splitting on anything that cannot be part of an address, then pulling the address out of
 * angle brackets, covers all of them without asking him to reformat anything first.
 */

/** Deliberately permissive: something@something.tld. Real delivery is the actual test — a
 *  stricter regex rejects valid addresses (plus-aliases, new TLDs) and protects nothing. */
export const INVALID_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export function parseEmails(raw: string): { valid: string[]; invalid: string[] } {
  const seen = new Set<string>()
  const valid: string[] = []
  const invalid: string[] = []

  for (const piece of raw.split(/[\s,;]+/)) {
    // "Dean Smith <dean@x.com>" -> dean@x.com. Quotes and trailing punctuation from a CSV
    // go too, or a pasted column ends up inviting `"dean@x.com"`.
    const m = /<([^>]+)>/.exec(piece)
    const value = (m ? m[1] : piece).trim().replace(/^["']+|["'.,;]+$/g, '').toLowerCase()
    if (!value) continue
    // Case-folded dedupe: the same person pasted twice, once from a contact export and once
    // by hand, must not receive two invitations.
    if (seen.has(value)) continue
    seen.add(value)
    ;(INVALID_EMAIL.test(value) ? valid : invalid).push(value)
  }

  return { valid, invalid }
}
