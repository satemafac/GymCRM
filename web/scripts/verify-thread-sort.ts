// Inbox ordering — pure unit tests, no DB.
//
// Written after the first version shipped a real bug in review: comparing unread COUNTS made
// two waiting threads with different counts tie at zero, so they were never sorted by
// recency. A trainer with several people waiting would have seen them in arbitrary order.
import { sortThreads, type ThreadSummary } from '../src/lib/message-data'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}
const t = (clientId: string, unread: number, lastAt: string): ThreadSummary => ({
  clientId,
  clientName: clientId,
  lastBody: '',
  lastAt,
  lastFromStaff: false,
  unread,
})
const order = (xs: ThreadSummary[]) => sortThreads(xs).map((x) => x.clientId).join(',')

ok(
  'waiting threads come before read ones, however old',
  order([t('read-new', 0, '2026-09-26T12:00'), t('waiting-old', 1, '2026-09-01T12:00')]) ===
    'waiting-old,read-new',
)
ok(
  'THE BUG: two waiting threads with different counts sort by recency, not count',
  order([t('three-old', 3, '2026-09-20T12:00'), t('one-new', 1, '2026-09-25T12:00')]) ===
    'one-new,three-old',
)
ok(
  'read threads sort newest first',
  order([t('a', 0, '2026-09-01T12:00'), t('b', 0, '2026-09-25T12:00'), t('c', 0, '2026-09-10T12:00')]) ===
    'b,c,a',
)
ok(
  'a full mixed inbox',
  order([
    t('read-old', 0, '2026-09-01T12:00'),
    t('wait-mid', 2, '2026-09-15T12:00'),
    t('read-new', 0, '2026-09-25T12:00'),
    t('wait-new', 5, '2026-09-24T12:00'),
  ]) === 'wait-new,wait-mid,read-new,read-old',
)
ok('an empty inbox is fine', sortThreads([]).length === 0)
const input = [t('b', 0, '2026-09-01T12:00'), t('a', 1, '2026-09-02T12:00')]
sortThreads(input)
ok('it does not mutate its input', input[0].clientId === 'b')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
