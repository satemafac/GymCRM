// Per-tenant sending identity — pure unit tests, no DB, no mailer.
//
// The studio's business name goes into the From header of every email its clients receive.
// It is typed by the trainer, so this suite treats it as hostile: a CR/LF must not start a
// header of its own, a quote must not end the display name, and a Reply-To must be one mailbox
// or nothing. Nothing here sends an email.
import {
  displayName,
  plainAddress,
  quoteDisplayName,
  senderHeaders,
  MAX_DISPLAY_NAME,
  escapeHtml,
} from '../src/lib/email-sender'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const PLATFORM = 'hello@mail.example.com'
const hdr = (businessName: string | null, ownerEmail: string | null = null, platformAddress = PLATFORM) =>
  senderHeaders({ businessName, ownerEmail, platformAddress })
// Nothing that reaches a header may carry a line break or any other control character.
const headerSafe = (s: string) => !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(s)

// ---- the rule --------------------------------------------------------------
{
  const h = hdr('Untapped Potential Performance', 'terrence@gmail.com')
  ok('From is the business name on the platform address', h.from === '"Untapped Potential Performance" <hello@mail.example.com>')
  ok('Reply-To is the owner', h.replyTo === 'terrence@gmail.com')
}
ok('a platform address configured as Name <addr> keeps only the addr', hdr('Studio', null, 'Platform <hello@mail.example.com>').from === '"Studio" <hello@mail.example.com>')

// ---- fallbacks: today's behaviour ------------------------------------------
ok('no name: From is the platform address exactly as configured', hdr(null).from === PLATFORM)
ok('no name keeps a configured platform display name', hdr(null, null, 'Untapped <hello@mail.example.com>').from === 'Untapped <hello@mail.example.com>')
ok('an empty name falls back', hdr('').from === PLATFORM)
ok('a whitespace-only name falls back', hdr('   \t ').from === PLATFORM)
ok('a name that is only control characters falls back', hdr('\r\n\u0000\u202e').from === PLATFORM)
ok('no owner email: no Reply-To at all', !('replyTo' in hdr('Studio', null)))
ok('an unparseable platform address is passed through, never rebuilt', hdr('Studio', null, 'not an address').from === 'not an address')
ok('the default resend.dev sender works too', hdr('Studio', null, 'onboarding@resend.dev').from === '"Studio" <onboarding@resend.dev>')

// ---- header injection through the name -------------------------------------
{
  const h = hdr('Evil\r\nBcc: x@y.com')
  ok('CRLF in the name cannot start a Bcc header', headerSafe(h.from) && !/\r|\n/.test(h.from))
  ok('…and its words stay apart, inside the quotes', h.from === '"Evil Bcc: x@y.com" <hello@mail.example.com>')
}
ok('a bare LF is stripped', headerSafe(hdr('A\nB').from))
ok('a bare CR is stripped', headerSafe(hdr('A\rB').from))
ok('a NUL and other C0 controls are stripped', headerSafe(hdr('A\u0000B\u0007C\u001bD').from))
ok('C1 controls (NEL) are stripped', headerSafe(hdr('A\u0085B').from))
ok('Unicode line and paragraph separators are stripped', headerSafe(hdr('A\u2028B\u2029C').from))
ok('a right-to-left override cannot reverse the name in the inbox', !/\u202e/.test(hdr('Studio\u202eliamg').from))
ok('tabs and runs of spaces collapse to one space', displayName('Iron \t\t  Temple') === 'Iron Temple')

// ---- quoting -------------------------------------------------------------
ok('a double quote is escaped, not left to end the name', hdr('The "Best" Gym').from === '"The \\"Best\\" Gym" <hello@mail.example.com>')
ok('a backslash is escaped', quoteDisplayName('A\\B') === '"A\\\\B"')
ok('a quote then an address cannot escape the quotes', hdr('x" <evil@y.com>, "z').from === '"x\\" evil@y.com, \\"z" <hello@mail.example.com>')
ok('angle brackets are dropped so the name cannot show a fake address', !/[<>]/.test(displayName('Terrence <terrence@x.com>') ?? ''))
ok('commas, apostrophes and ampersands survive inside the quotes', displayName("O'Brien & Co, Fitness") === "O'Brien & Co, Fitness")

// ---- names people actually have --------------------------------------------
ok('emoji survive', displayName('Lift 💪 Club') === 'Lift 💪 Club')
ok('a ZWJ emoji sequence survives intact', displayName('Gym 🏋🏽‍♀️') === 'Gym 🏋🏽‍♀️')
ok('accents survive', displayName('Énergie Fitness Montréal') === 'Énergie Fitness Montréal')
{
  const long = 'A'.repeat(200)
  ok('a long name is capped', Array.from(displayName(long) ?? '').length === MAX_DISPLAY_NAME)
  const emojiAtLimit = 'A'.repeat(MAX_DISPLAY_NAME - 1) + '💪💪'
  const cut = displayName(emojiAtLimit) ?? ''
  ok('the cap never splits an emoji in half', cut.isWellFormed() && cut.endsWith('💪'))
  ok('a trailing space left by the cap is trimmed', !/\s$/.test(displayName('A'.repeat(MAX_DISPLAY_NAME - 1) + ' tail') ?? ''))
}

// ---- Reply-To ---------------------------------------------------------------
ok('a plain address is accepted', plainAddress('terrence@gmail.com') === 'terrence@gmail.com')
ok('surrounding whitespace is trimmed', plainAddress('  terrence@gmail.com \n') === 'terrence@gmail.com')
ok('a plus-alias is accepted', plainAddress('anustalanic+test1@gmail.com') === 'anustalanic+test1@gmail.com')
ok('two addresses are rejected', plainAddress('a@x.com, b@x.com') === null)
ok('a semicolon list is rejected', plainAddress('a@x.com;b@x.com') === null)
ok('an injected header is rejected', plainAddress('a@x.com\r\nBcc: b@x.com') === null)
ok('a Name <addr> form is rejected (one plain mailbox only)', plainAddress('T <t@x.com>') === null)
ok('a missing TLD is rejected', plainAddress('t@localhost') === null)
ok('two @ are rejected', plainAddress('a@b@x.com') === null)
ok('a leading dot in the local part is rejected', plainAddress('.a@x.com') === null)
ok('consecutive dots are rejected', plainAddress('a..b@x.com') === null)
ok('a quoted local part is rejected', plainAddress('"a b"@x.com') === null)
ok('an over-long address is rejected', plainAddress('a'.repeat(250) + '@x.com') === null)
ok('an empty string is rejected', plainAddress('') === null)
ok('a bad owner email leaves no Reply-To rather than a broken one', !('replyTo' in hdr('Studio', 'a@x.com, b@x.com')))

// ---- names inside the HTML body -----------------------------------------------
// Through the two exported body builders too — proof the helper is APPLIED, not just correct.
// The key is cleared before lib/email loads (it reads it at import), and nothing calls a send.
process.env.RESEND_API_KEY = ''
void (async () => {
  const { inviteHtml, massEmailHtml } = await import('../src/lib/email')
  ok('escapeHtml escapes the five markup characters', escapeHtml(`<a href="x">'&'</a>`) === '&#60;a href=&#34;x&#34;&#62;&#39;&#38;&#39;&#60;/a&#62;')
  ok('escapeHtml leaves plain text, accents and emoji alone', escapeHtml('Énergie 💪 Fitness') === 'Énergie 💪 Fitness')
  ok('an ampersand becomes exactly one entity', escapeHtml('&') === '&#38;')
  {
    const html = inviteHtml({ tenantName: '<img src=x onerror=alert(1)>', inviterName: '"><script>x</script>', acceptUrl: 'https://app.example/invite/t' })
    ok('a business name cannot become markup in an invite', !html.includes('<img') && html.includes('&#60;img src=x'))
    ok('nor can the inviter', !html.includes('<script'))
  }
  {
    const html = massEmailHtml({ body: 'Love you <3\nSee you & yours', tenantName: 'A&B <Gym>', unsubscribeUrl: 'https://app.example/unsubscribe/t' })
    ok('mass email still escapes the body and keeps its line breaks', html.includes('Love you &#60;3<br />See you &#38; yours'))
    ok('mass email escapes the studio name in its footer', html.includes('train with A&#38;B &#60;Gym&#62;'))
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail === 0 ? 0 : 1)
})()
