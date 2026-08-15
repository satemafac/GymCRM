// Should we show the "add to Home Screen" guide, and what should it say?
//
// Pure, and taking its environment as an argument, for one reason: the first version read
// `navigator` directly and shipped a bug I only caught by looking at a screenshot — an iPhone
// was told its Share button was at the top of the screen, because the iPadOS heuristic
// (MacIntel + touch points) matched at the same time as the explicit iPhone signal and won.
// Nothing could have tested that. Split out, every branch is one assertion.

export type IosInstall =
  | { show: false }
  | {
      show: true
      /** Where to look for the Share button on this device and browser. */
      shareHint: string
    }

export type BrowserEnv = {
  userAgent: string
  /** `navigator.platform`. iPadOS 13+ reports 'MacIntel'. */
  platform: string
  maxTouchPoints: number
  /** `navigator.standalone` — the iOS-only "launched from Home Screen" flag. */
  standalone: boolean
  /** `matchMedia('(display-mode: standalone)').matches`. */
  displayModeStandalone: boolean
}

export function resolveIosInstall(env: BrowserEnv): IosInstall {
  const isIPhone = /iPhone|iPod/.test(env.userAgent)
  // iPadOS 13+ deliberately reports itself as desktop Safari. Touch points give it away —
  // but this is a heuristic, so it must never override an explicit signal.
  const isIPad =
    /iPad/.test(env.userAgent) || (env.platform === 'MacIntel' && env.maxTouchPoints > 1)
  if (!isIPhone && !isIPad) return { show: false }

  // Already installed — never nag someone who has done the thing.
  if (env.standalone || env.displayModeStandalone) return { show: false }

  // Chrome, Edge and friends are NOT sent to Safari. Since iOS 16.4 third-party browsers can
  // add to the Home Screen themselves, and web push works from apps added that way — the flow
  // is the same Share -> Add to Home Screen. An earlier version told them to switch browser
  // first, which was simply wrong and added a step to the one thing we want people to finish.
  // (Narrow exception, deliberately not in the copy: in the EU, iOS 17.4+ browsers running a
  // non-WebKit engine may not offer it. This studio's clients are in Maryland and Virginia.)
  const isSafari = !/CriOS|FxiOS|EdgiOS|OPiOS|Mercury/.test(env.userAgent)

  // Only Safari's Share button has a position worth naming. In other browsers it moves around
  // between versions, so point at the menu instead of asserting a spot that may be wrong —
  // the glyph shown beside the step is the reliable cue.
  const shareHint = !isSafari
    ? 'in the toolbar, or under the ⋯ menu'
    : // iPhone tested FIRST: it is the definitive signal, isIPad is partly inference, and a
      // device matching both should be believed about the explicit half.
      isIPhone
      ? 'at the bottom of the screen'
      : 'at the top of the screen'

  return { show: true, shareHint }
}

/** Read the live browser. Split from the rule above so the rule stays testable. */
export function readBrowserEnv(): BrowserEnv {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: (navigator as unknown as { standalone?: boolean }).standalone === true,
    displayModeStandalone: window.matchMedia('(display-mode: standalone)').matches,
  }
}
