import { ViewportProbeReadout } from '@/components/viewport-probe-readout'

// A diagnostic for the cold-launch nav bar, not a product screen.
//
// Six attempts have been made at this bug from screenshots and reasoning, and the last one
// was demonstrably useless — it re-set a meta tag that was already correct in the same
// <head>. The bar cannot be reproduced in a desktop browser or a headless one, because the
// trigger is an installed iOS PWA cold-starting from the service worker's cached document.
//
// So: measure on the device instead of guessing a seventh time. A script in the document
// head records the viewport geometry at the earliest observable moment, again at load, and
// again after things settle. This page shows what it captured.
export default function ViewportDebugPage() {
  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Viewport diagnostic</h1>
      <p className="mt-2 text-sm text-muted">
        Force-quit the app, cold launch it, then open this screen and share the numbers.
        Whether the bar floated on that launch is the important part.
      </p>
      <div className="mt-6">
        <ViewportProbeReadout />
      </div>
    </>
  )
}
