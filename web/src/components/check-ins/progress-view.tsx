/* eslint-disable @next/next/no-img-element */
import type { MetricSeries, Progress } from '@/lib/check-in-data'

// A sparkline, drawn as inline SVG.
//
// No charting library: this is one polyline over a handful of points, and pulling in
// Recharts would cost more kilobytes than the entire rest of this screen. The shape is the
// message — a client wants to see "going the right way", not read exact values off an axis,
// and the first/last/best numbers beside it carry the precision.
function Sparkline({ points }: { points: { on: string; value: number }[] }) {
  const w = 280
  const h = 48
  const pad = 4
  const values = points.map((p) => p.value)
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const span = hi - lo || 1

  const coords = points.map((p, i) => {
    const x = pad + (i / Math.max(1, points.length - 1)) * (w - pad * 2)
    // SVG y grows downward, so a higher value must sit closer to the top.
    const y = h - pad - ((p.value - lo) / span) * (h - pad * 2)
    return [x, y] as const
  })

  const last = coords[coords.length - 1]

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-12 w-full"
      preserveAspectRatio="none"
      role="img"
      aria-label={`Trend from ${values[0]} to ${values[values.length - 1]}`}
    >
      <polyline
        points={coords.map(([x, y]) => `${x},${y}`).join(' ')}
        fill="none"
        stroke="var(--color-brand)"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last[0]} cy={last[1]} r={3} fill="var(--color-brand)" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function fmtDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  if (!y || !m || !d) return day
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function Metric({ series }: { series: MetricSeries }) {
  const first = series.points[0]
  const last = series.points[series.points.length - 1]
  const delta = last.value - first.value
  const rounded = Math.round(delta * 10) / 10

  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <header className="flex items-baseline justify-between gap-2">
        <h3 className="min-w-0 truncate text-sm text-muted">{series.prompt}</h3>
        <span className="shrink-0 text-lg font-medium tabular-nums text-fg">{last.value}</span>
      </header>

      <div className="mt-2">
        <Sparkline points={series.points} />
      </div>

      <footer className="mt-1 flex items-baseline justify-between text-xs tabular-nums text-subtle">
        <span>{fmtDay(first.on)}</span>
        {/* Direction is stated in words as well as sign — "down 4.2" is unambiguous where a
            colour or an arrow alone would not be, and down is not universally good. */}
        <span className={rounded === 0 ? 'text-muted' : 'text-fg'}>
          {rounded === 0
            ? 'no change'
            : `${rounded > 0 ? 'up' : 'down'} ${Math.abs(rounded)} since ${fmtDay(first.on)}`}
        </span>
        <span>{fmtDay(last.on)}</span>
      </footer>
    </section>
  )
}

export function ProgressView({
  progress,
  photoUrls,
}: {
  progress: Progress
  /** Signed URLs keyed by storage path — the bucket is private. */
  photoUrls: Record<string, string>
}) {
  const { metrics, photos } = progress

  if (metrics.length === 0 && photos.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
        Nothing to chart yet. Numbers and photos from submitted check-ins show up here, so
        you can see the trend over weeks rather than one week at a time.
      </p>
    )
  }

  return (
    <div className="space-y-6">
      {metrics.length > 0 && (
        <div className="space-y-3">
          {metrics.map((m) => (
            <Metric key={m.prompt} series={m} />
          ))}
        </div>
      )}

      {photos.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
            Progress photos
          </h2>
          {/* Horizontal strip: photos are for comparing against each other, and side by
              side is how you see change. Scroll-snap so each lands squarely. */}
          <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
            {photos.map((p) => {
              const url = photoUrls[p.path]
              return (
                <li key={`${p.checkInId}-${p.path}`} className="w-40 shrink-0 snap-start">
                  {url ? (
                    <img
                      src={url}
                      alt={`${p.prompt}, ${fmtDay(p.on)}`}
                      loading="lazy"
                      className="h-52 w-40 rounded-xl border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-52 w-40 items-center justify-center rounded-xl border border-dashed border-border text-xs text-subtle">
                      Unavailable
                    </div>
                  )}
                  <p className="mt-1 text-xs tabular-nums text-muted">{fmtDay(p.on)}</p>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
