// Who an email says it is from — pure, no I/O, so the boundary can be unit-tested
// (verify:email-sender).
//
// Every email leaves from the one platform address (RESEND_FROM_EMAIL); nobody verifies DNS.
// What changes per tenant is the display name — the studio's business name — and a Reply-To
// of the studio owner's own address, so a client who hits Reply reaches their trainer rather
// than a mailbox nobody reads.
//
// The business name is TRAINER-CONTROLLED TEXT GOING INTO A MAIL HEADER. That is why this is
// its own module: a CR/LF in it would be header injection (`Evil\r\nBcc: everyone@…`), an
// unescaped quote would end the display name early, and a bidi override could make the name
// read as something else in the inbox. All of that is decided here and nowhere else.

/** What a send needs to know about the studio it is sending for. */
export type TenantSender = { name: string | null; ownerEmail: string | null }

export type SenderHeaders = { from: string; replyTo?: string }

/** Long enough for any real business name; short enough that no inbox truncates it badly. */
export const MAX_DISPLAY_NAME = 64

// Control characters (C0, DEL, C1 — CR, LF and TAB among them), line/paragraph separators,
// bidi embeddings/overrides/isolates and the BOM. ZWJ is deliberately NOT here: emoji
// sequences (🏋🏽‍♀️) are built from it.
const UNSAFE = /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069\ufeff]/gu

/**
 * A business name made safe to sit inside a quoted display name, or null when nothing is left.
 * Unsafe characters become spaces (so `Evil\r\nBcc:` cannot join two words into one), runs of
 * whitespace collapse, and angle brackets go — legal inside quotes, but a name that reads
 * `Terrence <terrence@x.com>` would show the inbox an address the mail did not come from.
 */
export function displayName(raw: string | null | undefined): string | null {
  if (!raw) return null
  const clean = raw.replace(UNSAFE, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()
  // Cut on code points, never inside a surrogate pair, so an emoji at the limit is whole or gone.
  const capped = Array.from(clean).slice(0, MAX_DISPLAY_NAME).join('').trim()
  return capped || null
}

/** RFC 5322 quoted-string: backslash and double quote are the two characters that need escaping. */
export function quoteDisplayName(name: string): string {
  return `"${name.replace(/[\\"]/g, (c) => `\\${c}`)}"`
}

// One plain addr-spec: ASCII local part (dot-atom), dotted domain with a TLD. Anything that
// could make it two addresses or a header of its own — a comma, a space, a CR/LF, angle
// brackets, quotes — is outside the character class, so it fails.
const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/
const LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/

/** The address, trimmed, when it is a plausible single mailbox; otherwise null. */
export function plainAddress(raw: string | null | undefined): string | null {
  if (!raw) return null
  const s = raw.trim()
  if (s.length > 254) return null
  const at = s.lastIndexOf('@')
  if (at <= 0 || s.indexOf('@') !== at) return null
  const local = s.slice(0, at)
  const labels = s.slice(at + 1).split('.')
  if (local.length > 64 || !LOCAL.test(local)) return null
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return null
  if (!/^[A-Za-z]{2,}$/.test(labels[labels.length - 1])) return null
  return s
}

/**
 * The From and Reply-To for one send.
 *
 *   from     `"<business name>" <platform address>` — or the platform address exactly as
 *            configured when there is no usable name (today's behaviour)
 *   replyTo  the owner's address when it is a plausible single mailbox; otherwise omitted, so
 *            replies go to From as they always have
 *
 * The platform address may itself be configured as `Name <addr>`; only the addr is kept when a
 * studio name replaces it. If it cannot be parsed at all it is passed through untouched — this
 * function never invents an address.
 */
export function senderHeaders(opts: {
  businessName: string | null | undefined
  platformAddress: string
  ownerEmail: string | null | undefined
}): SenderHeaders {
  const bracketed = /<([^<>]+)>\s*$/.exec(opts.platformAddress)
  const platform = plainAddress(bracketed ? bracketed[1] : opts.platformAddress)
  const name = displayName(opts.businessName)
  const from = name && platform ? `${quoteDisplayName(name)} <${platform}>` : opts.platformAddress
  const replyTo = plainAddress(opts.ownerEmail)
  return replyTo ? { from, replyTo } : { from }
}


/**
 * Text for an email's HTML body. Business names, client names, programme and check-in titles
 * are all typed by someone, and none of them should become markup in somebody else's inbox.
 * Subjects are plain text and are NOT passed through this.
 */
export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
