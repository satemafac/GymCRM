'use client'

import { type Metric, METRIC_UNIT, type SessionPoint } from '@/lib/exercise-stats'
import { kgToLb } from '@/lib/units'

// A date-only "YYYY-MM-DD" parsed with new Date() is UTC midnight, which renders as the
// previous day west of Greenwich. Split the parts and build a local date instead.
function shortDate(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Storage units (kg / reps) to what the client actually reads. */
export function displayValue(value: number, metric: Metric): number {
  return METRIC_UNIT[metric] === 'lb' ? kgToLb(value) : Math.round(value)
}

export function formatValue(value: number, metric: Metric): string {
  const n = displayValue(value, metric)
  return METRIC_UNIT[metric] === 'lb' ? `${n.toLocaleString()} lb` : `${n.toLocaleString()} reps`
}

const W = 320
const H = 132
const PAD = { top: 10, right: 8, bottom: 22, left: 38 }

export function ProgressChart({ points, metric }: { points: SessionPoint[]; metric: Metric }) {
  if (points.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-border px-4 text-center text-sm text-subtle">
        No logged sets yet for this metric.
      </div>
    )
  }

  const values = points.map((p) => displayValue(p.value, metric))
  const max = Math.max(...values)
  const min = Math.min(...values)
  // Pad the band so a flat line sits mid-chart instead of hugging an edge, and a single
  // session still has somewhere to sit.
  const span = max - min || Math.max(max * 0.1, 1)
  const top = max + span * 0.15
  const bottom = Math.max(0, min - span * 0.15)

  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const x = (i: number) =>
    PAD.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW)
  const y = (v: number) => PAD.top + plotH - ((v - bottom) / (top - bottom || 1)) * plotH

  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ')
  const area = `${line} L${x(values.length - 1)},${PAD.top + plotH} L${x(0)},${PAD.top + plotH} Z`
  const unit = METRIC_UNIT[metric] === 'lb' ? 'lb' : ''
  const tickLabel = (v: number) =>
    `${Math.round(v).toLocaleString()}${unit ? ` ${unit}` : ''}`

  // Drop gridlines whose label repeats. A single session (or a perfectly flat run) collapses
  // the value band, so all three ticks round to the same number — three lines labelled
  // "15 reps" reads like a broken axis rather than a flat one.
  const seenLabels = new Set<string>()
  const ticks = [bottom, (bottom + top) / 2, top].filter((t) => {
    const label = tickLabel(t)
    if (seenLabels.has(label)) return false
    seenLabels.add(label)
    return true
  })

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      role="img"
      aria-label={`Progress chart with ${points.length} session${points.length === 1 ? '' : 's'}`}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={y(t)}
            y2={y(t)}
            stroke="var(--color-border)"
            strokeWidth="1"
          />
          <text
            x={PAD.left - 6}
            y={y(t) + 3.5}
            textAnchor="end"
            className="tabular-nums"
            fontSize="9"
            fill="var(--color-subtle)"
          >
            {tickLabel(t)}
          </text>
        </g>
      ))}

      <path d={area} fill="var(--color-brand)" opacity="0.10" />
      <path
        d={line}
        fill="none"
        stroke="var(--color-brand)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {points.map((p, i) => (
        <g key={p.day}>
          {p.isPr && <circle cx={x(i)} cy={y(values[i])} r="5.5" fill="var(--color-warning)" opacity="0.28" />}
          <circle
            cx={x(i)}
            cy={y(values[i])}
            r={p.isPr ? 3.4 : 2.6}
            fill={p.isPr ? 'var(--color-warning)' : 'var(--color-brand)'}
          />
        </g>
      ))}

      {/* First and last dates only — intermediate labels collide on a phone. */}
      <text x={PAD.left} y={H - 6} fontSize="9" fill="var(--color-subtle)">
        {shortDate(points[0].day)}
      </text>
      {points.length > 1 && (
        <text x={W - PAD.right} y={H - 6} textAnchor="end" fontSize="9" fill="var(--color-subtle)">
          {shortDate(points[points.length - 1].day)}
        </text>
      )}
    </svg>
  )
}
