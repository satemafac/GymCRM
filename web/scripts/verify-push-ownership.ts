// Push endpoint ownership — pure unit tests, no database.
//
// These exist because verify-push.mjs CANNOT cover this. That suite drives the tables through
// RLS, and `push_subscriptions` is written with the service role: the ownership rule is
// enforced in application code, so a green RLS suite says nothing about it. That gap is
// exactly how an endpoint-hijack shipped — the upsert conflicted on `endpoint` alone, letting
// any signed-in caller take over another user's subscription row.
import { isAllowedEndpoint, mayClaimEndpoint } from '../src/lib/push-ownership'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const ME = 'profile-me'
const THEM = 'profile-them'
const KEYS = { p256dh: 'key-a', auth: 'auth-a' }
const OTHER_KEYS = { p256dh: 'key-b', auth: 'auth-b' }

ok('a brand new endpoint may be claimed', mayClaimEndpoint(null, KEYS, ME))

ok(
  'my own endpoint may be re-registered (refreshing last_seen_at / user agent)',
  mayClaimEndpoint({ profile_id: ME, ...KEYS }, KEYS, ME),
)

ok(
  "my own endpoint may be re-registered even if the browser's keys rotated",
  mayClaimEndpoint({ profile_id: ME, ...KEYS }, OTHER_KEYS, ME),
)

// The attack: a caller posts an endpoint they do not hold, with junk keys, to take the row.
ok(
  "another user's endpoint CANNOT be claimed without its keys",
  !mayClaimEndpoint({ profile_id: THEM, ...KEYS }, OTHER_KEYS, ME),
)

// The legitimate case the admin-write exists for: one device, two logins. The browser returns
// the same endpoint AND the same keys, which is what distinguishes it from the attack above.
ok(
  'a shared browser CAN move its endpoint between accounts (same keys prove possession)',
  mayClaimEndpoint({ profile_id: THEM, ...KEYS }, KEYS, ME),
)

ok(
  'a half-match is not possession — both keys must agree',
  !mayClaimEndpoint({ profile_id: THEM, ...KEYS }, { p256dh: 'key-a', auth: 'auth-b' }, ME),
)

// --- endpoint scheme -------------------------------------------------------------------
// web-push POSTs to this URL verbatim, so it is SSRF-shaped. Real push services are all
// https; nothing else should be reachable.
ok(
  'a real FCM endpoint is accepted',
  isAllowedEndpoint('https://fcm.googleapis.com/fcm/send/abc123'),
)
ok('an Apple endpoint is accepted', isAllowedEndpoint('https://web.push.apple.com/xyz'))
ok('plain http is refused', !isAllowedEndpoint('http://169.254.169.254/latest/meta-data/'))
ok('a non-http scheme is refused', !isAllowedEndpoint('file:///etc/passwd'))
ok('garbage is refused rather than thrown on', !isAllowedEndpoint('not a url'))

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
