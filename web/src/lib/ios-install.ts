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
      /** They are in Chrome/Firefox/Edge on iOS; send them to Safari first. */
      needsSafari: boolean
      /** Where the Share button actually is on this device. */
      sharePosition: string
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

  // Every iOS browser is WebKit underneath, but Add to Home Screen is only dependable in
  // Safari's Share sheet — and push notifications are the whole reason we are here, so send
  // them somewhere that definitely works rather than a path that half does.
  const needsSafari = /CriOS|FxiOS|EdgiOS|OPiOS|Mercury/.test(env.userAgent)

  return {
    show: true,
    needsSafari,
    // iPhone tested FIRST: it is the definitive signal, isIPad is partly inference, and a
    // device matching both should be believed about the explicit half.
    sharePosition: isIPhone ? 'at the bottom of the screen' : 'at the top of the screen',
  }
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
