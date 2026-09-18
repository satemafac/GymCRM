'use client'

import { Model } from '@plexapro/react-body-highlighter'
import { type Muscle, muscleLabel, muscleList } from '@/lib/muscles'
import { slugsFor, secondarySlugsFor } from '@/lib/muscle-map-adapter'

// The body map: front and back anatomy with the worked muscles lit up.
//
// This is the "tutorial" the trainer asked for after the Hevy demo — not a video, just a
// diagram showing what the movement works. One drawing, driven by data, so all 128 exercises
// (and every one he adds later) are covered without per-exercise artwork.
//
// The drawing is @plexapro/react-body-highlighter (MIT, zero runtime dependencies, ships
// "use client" for the App Router). It replaced two hand-drawn attempts: the first was
// rounded rectangles — "it looks like a stick figure" — and the second, tapered paths, was
// better but still "basic". He was right both times. Hand-authoring anatomy is not a good use
// of anyone's time when a library exists that does it properly.
//
// The PROPS ARE UNCHANGED from the hand-drawn version on purpose: `primary` / `secondary` in
// our own vocabulary. Everything upstream — the exercise detail view, the muscle editor's
// live preview, the training-balance card — keeps working without knowing the drawing was
// swapped. `lib/muscle-map-adapter.ts` does the translation, and documents the three muscles
// the model has no region for.

// Brand tokens are CSS variables and this library takes colour strings, so they are handed
// through as `var(...)`. Hardcoding hex here would be the one place in the app that drifts
// when the brand changes.
const BODY = 'var(--color-elevated)'
const BORDER = 'var(--color-bg)'
const PRIMARY = 'var(--color-brand)'
/** Secondary reads as "also involved" — the same hue stepped back, like the legend dots. */
const SECONDARY = 'color-mix(in oklab, var(--color-brand) 45%, var(--color-elevated))'

function View({
  side,
  primary,
  secondary,
  label,
}: {
  side: 'anterior' | 'posterior'
  primary: Muscle[]
  secondary: Muscle[]
  label: string
}) {
  // Two entries, not one: the model interpolates `highlightedColors` by frequency, so
  // frequency 1 takes the first colour and 2 the second. That is how one diagram shows two
  // strengths of involvement in a single pass.
  const data = [
    { name: 'secondary', muscles: secondarySlugsFor(primary, secondary, side), frequency: 1 },
    { name: 'primary', muscles: slugsFor(primary, side), frequency: 2 },
  ].filter((d) => d.muscles.length > 0)

  return (
    <figure className="flex flex-col items-center gap-1">
      {/* The library's own wrapper has no intrinsic height, so the SVG rendered at 0x0 —
          present in the DOM, invisible on screen, and silent about it. Both the wrapper and
          the SVG are sized explicitly through the props it provides for this. */}
      <div role="img" aria-label={label} className="h-40 sm:h-48">
        <Model
          type={side}
          data={data}
          bodyColor={BODY}
          highlightedColors={[SECONDARY, PRIMARY]}
          borderColor={BORDER}
          borderWidth={0.5}
          style={{ height: '100%' }}
          svgStyle={{ height: '100%', width: 'auto' }}
        />
      </div>
      <figcaption className="text-[11px] uppercase tracking-wide text-subtle">
        {side === 'anterior' ? 'front' : 'back'}
      </figcaption>
    </figure>
  )
}

export function MuscleMap({
  primary,
  secondary,
  className,
}: {
  primary: Muscle[]
  secondary: Muscle[]
  className?: string
}) {
  const label =
    primary.length === 0
      ? 'Muscle diagram'
      : primary.includes('full_body')
        ? 'Muscle diagram: full body'
        : `Muscle diagram: works ${muscleList(primary)}` +
          (secondary.length ? `, also ${muscleList(secondary)}` : '')

  return (
    <div className={className}>
      <div className="flex items-end justify-center gap-2">
        <View side="anterior" primary={primary} secondary={secondary} label={label} />
        <View
          side="posterior"
          primary={primary}
          secondary={secondary}
          label="Muscle diagram, back view"
        />
      </div>

      {/* The legend carries OUR vocabulary, which is the one the trainer reviewed and the one
          the client reads. It also covers the approximations: a pulldown lights the upper
          back on the drawing and still says "Lats" underneath it. */}
      {(primary.length > 0 || secondary.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
          {primary.map((m) => (
            <span key={m} className="inline-flex items-center gap-1.5 text-xs text-fg">
              <span className="h-2 w-2 rounded-full bg-brand" aria-hidden />
              {muscleLabel(m)}
            </span>
          ))}
          {secondary.map((m) => (
            <span key={m} className="inline-flex items-center gap-1.5 text-xs text-muted">
              <span className="h-2 w-2 rounded-full bg-brand/40" aria-hidden />
              {muscleLabel(m)}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
