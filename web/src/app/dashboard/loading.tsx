// Shown while a dashboard route's server render is in flight.
//
// I argued against this when local navigation measured ~300ms — a skeleton that appears and
// vanishes inside a third of a second reads as a flicker, worse than a brief wait. In
// production it's 2-3s, mostly serverless cold start, and at that length the old screen
// just sitting there looks like the tap didn't register. Above ~1s a skeleton is the right
// answer; below it, it isn't. Same principle, different number.
//
// Deliberately structural, not decorative: fixed-height blocks in the same rhythm as the
// real content so the layout doesn't jump when the data lands. No spinner — a spinner says
// "waiting", a skeleton says "this is what's coming".
function Line({ w }: { w: string }) {
  return <div className={`h-3 rounded bg-elevated ${w}`} />
}

function Card() {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <Line w="w-1/3" />
      <Line w="w-2/3" />
    </div>
  )
}

export default function DashboardLoading() {
  return (
    // aria-busy + a polite live region: a screen reader hears that something is loading
    // instead of silence. motion-safe gates the pulse for prefers-reduced-motion.
    <div aria-busy="true" aria-live="polite" className="motion-safe:animate-pulse">
      <span className="sr-only">Loading…</span>
      <div className="h-8 w-40 rounded bg-elevated" />
      <div className="mt-6 space-y-3">
        <Card />
        <Card />
        <Card />
      </div>
    </div>
  )
}
