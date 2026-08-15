// The iOS "add to Home Screen" decision — pure unit tests, no browser.
//
// This rule decides whether an iPhone user ever learns the one manual step that makes push
// notifications work on iOS. Its first version shipped a bug caught only by eye: the iPadOS
// heuristic (MacIntel + touch points) matched alongside the explicit iPhone signal and beat
// it, so an iPhone was told its Share button was at the top of the screen.
import { resolveIosInstall, type BrowserEnv } from '../src/lib/ios-install'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1',
  ipadOS13:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
}

const env = (over: Partial<BrowserEnv>): BrowserEnv => ({
  userAgent: UA.iphoneSafari,
  platform: 'iPhone',
  maxTouchPoints: 5,
  standalone: false,
  displayModeStandalone: false,
  ...over,
})

// --- who sees it ------------------------------------------------------------------------
ok('iPhone in Safari sees the guide', resolveIosInstall(env({})).show)
ok(
  'iPad (iPadOS 13+, reports MacIntel) sees the guide',
  resolveIosInstall(env({ userAgent: UA.ipadOS13, platform: 'MacIntel', maxTouchPoints: 5 })).show,
)
ok(
  'desktop Mac does NOT (MacIntel but no touch)',
  !resolveIosInstall(env({ userAgent: UA.macSafari, platform: 'MacIntel', maxTouchPoints: 0 }))
    .show,
)
ok(
  'Android does NOT — it gets the real install prompt',
  !resolveIosInstall(env({ userAgent: UA.androidChrome, platform: 'Linux armv8l', maxTouchPoints: 5 }))
    .show,
)

// --- already installed: never nag ---------------------------------------------------------
ok(
  'an installed iPhone app is not nagged (navigator.standalone)',
  !resolveIosInstall(env({ standalone: true })).show,
)
ok(
  'an installed iPhone app is not nagged (display-mode)',
  !resolveIosInstall(env({ displayModeStandalone: true })).show,
)

// --- what it says -------------------------------------------------------------------------
const iphone = resolveIosInstall(env({}))
ok(
  'iPhone Safari is told the Share button is at the BOTTOM',
  iphone.show && iphone.shareHint.includes('bottom'),
)

// The regression: iPadOS-style platform values alongside an explicit iPhone UA. Before the
// fix the heuristic won and sent an iPhone user to the top of the screen.
const spoofed = resolveIosInstall(
  env({ userAgent: UA.iphoneSafari, platform: 'MacIntel', maxTouchPoints: 5 }),
)
ok(
  'an explicit iPhone UA beats the iPad heuristic when both match',
  spoofed.show && spoofed.shareHint.includes('bottom'),
)

const ipad = resolveIosInstall(
  env({ userAgent: UA.ipadOS13, platform: 'MacIntel', maxTouchPoints: 5 }),
)
ok('iPad Safari is told the Share button is at the TOP', ipad.show && ipad.shareHint.includes('top'))

// Chrome/Edge on iOS have been able to add to the Home Screen since iOS 16.4, and push works
// from apps added there — so they get the SAME steps, never "go and open Safari".
const chrome = resolveIosInstall(env({ userAgent: UA.iphoneChrome }))
ok('Chrome on iOS still sees the guide', chrome.show)
ok(
  'Chrome on iOS is NOT told to switch to Safari',
  chrome.show && !/safari/i.test(chrome.shareHint),
)
ok(
  "Chrome on iOS is pointed at its menu, not Safari's toolbar position",
  chrome.show && chrome.shareHint.includes('menu'),
)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
