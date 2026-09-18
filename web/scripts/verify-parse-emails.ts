// Pasted-list parsing — pure unit tests, no DB, no browser.
//
// Bulk invites exist so the trainer can move a roster across by hand without typing it, which
// means this function meets whatever format his list happens to be in. Every case below is a
// real way a list arrives, not a hypothetical.
import { parseEmails } from '../src/lib/parse-emails'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}
const valid = (s: string) => parseEmails(s).valid
const invalid = (s: string) => parseEmails(s).invalid

// ---- the shapes a list actually arrives in ---------------------------------
ok('a spreadsheet column (newlines)', valid('a@x.com\nb@x.com\nc@x.com').length === 3)
ok('a mail client To: field (comma-space)', valid('a@x.com, b@x.com, c@x.com').length === 3)
ok('spaces, from a text message', valid('a@x.com b@x.com').length === 2)
ok('semicolons, from Outlook', valid('a@x.com; b@x.com').length === 2)
ok('mixed separators in one paste', valid('a@x.com,b@x.com\n c@x.com;d@x.com').length === 4)

// ---- contact exports --------------------------------------------------------
ok('angle brackets are unwrapped', valid('Dean Smith <dean@x.com>')[0] === 'dean@x.com')
ok(
  'a whole contact line resolves to one address',
  valid('"Sarah Jones" <sarah@x.com>, karl@x.com').join() === 'sarah@x.com,karl@x.com',
)
ok('CSV quotes are stripped', valid('"dean@x.com"')[0] === 'dean@x.com')
ok('a trailing comma or period does not become part of the address', valid('dean@x.com.')[0] === 'dean@x.com')

// ---- the same person twice --------------------------------------------------
ok('an exact duplicate is sent once', valid('a@x.com\na@x.com').length === 1)
ok('case is folded before deduping', valid('Dean@X.com\ndean@x.com').length === 1)
ok(
  'the same person via two formats is still one invite',
  valid('dean@x.com\nDean Smith <DEAN@x.com>').length === 1,
)

// ---- addresses are lowercased ----------------------------------------------
ok('addresses are normalised to lowercase', valid('Dean@Example.COM')[0] === 'dean@example.com')

// ---- plus-aliases survive ---------------------------------------------------
// The trainer watched us use these on the call to make test clients; rejecting them would
// break the exact trick we taught him.
ok('a plus-alias is valid', valid('anustalanic+test1@gmail.com').length === 1)

// ---- what must be reported as junk -----------------------------------------
ok('a bare name is invalid', invalid('Dean Smith').length === 2)
ok('a missing TLD is invalid', invalid('dean@localhost').length === 1)
ok('a missing @ is invalid', invalid('deanx.com').length === 1)
ok('junk does not contaminate the valid list', valid('dean@x.com\nnonsense').length === 1)
ok('and the junk is reported', invalid('dean@x.com\nnonsense')[0] === 'nonsense')

// ---- empty and whitespace ---------------------------------------------------
ok('an empty paste yields nothing', valid('').length === 0 && invalid('').length === 0)
ok('whitespace only yields nothing', valid('  \n\n  ').length === 0)
ok('leading and trailing blank lines are ignored', valid('\n\na@x.com\n\n').length === 1)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
