// Finding a client in the picker (lib/roster-data.ts `matchesRoster`) — pure unit tests.
//
// The picker is how a trainer starts a conversation (O10), and next how he picks a client for
// a task or a programme. A search that misses "José" because he typed "jose" reads as "that
// client isn't here".
import { matchesRoster } from '../src/lib/roster-data'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const jose = { name: 'José Álvarez', email: 'jalvarez@example.com' }
const kid = { name: 'Mia Turner', email: null }

ok('a name matches regardless of case', matchesRoster(jose, 'JOSÉ'))
ok('accents do not have to be typed', matchesRoster(jose, 'jose alvarez'))
ok('words match in any order', matchesRoster(jose, 'alv jo'))
ok('the email matches too', matchesRoster(jose, 'jalvarez@'))
ok('every word has to match', !matchesRoster(jose, 'jose turner'))
ok('extra spaces are ignored', matchesRoster(jose, '   jose   '))
ok('a client with no email (a family member) still matches by name', matchesRoster(kid, 'mia'))
ok('and is never matched by the word "null"', !matchesRoster(kid, 'null'))
ok('a stranger does not match', !matchesRoster(jose, 'priya'))

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
