import { type Muscle, muscleLabel, muscleList } from '@/lib/muscles'

// The body map: front and back silhouettes with the worked muscles lit up.
//
// This is the "tutorial" the trainer asked for after the Hevy demo — not a video, just a
// diagram showing what the movement works. One drawing, driven by data, so all 127
// exercises (and every one he adds later) are covered without per-exercise artwork.
//
// Bilateral muscles are drawn once on the left half and mirrored, which is why the shapes
// below only ever use x < 50: it guarantees symmetry and halves the geometry to maintain.

type Tone = 'primary' | 'secondary' | 'off'

function toneOf(muscle: Muscle, primary: Set<Muscle>, secondary: Set<Muscle>): Tone {
  if (primary.has('full_body')) return 'primary'
  if (primary.has(muscle)) return 'primary'
  if (secondary.has(muscle)) return 'secondary'
  return 'off'
}

const FILL: Record<Tone, string> = {
  primary: 'var(--color-brand)',
  secondary: 'var(--color-brand)',
  off: 'var(--color-border-strong)',
}
const OPACITY: Record<Tone, number> = { primary: 1, secondary: 0.42, off: 1 }

/**
 * The neutral body underneath the muscles — head, limbs, torso mass.
 *
 * Rewritten 2026-09-17. It was six rounded rectangles and two ellipses, and Terrence's
 * verdict on seeing it was "it looks like a stick figure" (2026-09-07 ¶103). He was right:
 * a torso of constant width with rectangles stuck to it reads as a mannequin, and the
 * muscles painted on top inherited that.
 *
 * What changed is only the body — every muscle path above is untouched, so the coordinate
 * envelope is preserved exactly: head around y 5-35, torso 44-126, arms from the shoulder at
 * y 47 to the hand at 137, legs 120-234, everything mirrored about x = 50.
 *
 * The one thing that makes it read as a trained body rather than a tube is taper: wide at
 * the deltoids, narrow at the waist, out again at the hips, and a pinch at each joint. Limbs
 * are drawn as closed tapered paths rather than capsules for the same reason.
 */
function Silhouette() {
  const base = 'var(--color-elevated)'
  return (
    <g fill={base}>
      {/* Head and neck as one shape: a bare ellipse floating above a rectangle was half the
          mannequin problem. Slight narrowing at the jaw, trapezius slope into the shoulders. */}
      <path d="M50,4.5 C57,4.5 62.5,10 62.5,19 C62.5,26 59.5,32 55.5,34.5 L55.5,42 C55.5,45 53,46.5 50,46.5 C47,46.5 44.5,45 44.5,42 L44.5,34.5 C40.5,32 37.5,26 37.5,19 C37.5,10 43,4.5 50,4.5 Z" />

      {/* Torso: shoulders 36 wide, waist pulled in to 28, hips back out to 33. */}
      <path d="M32.5,49 C34,44.5 40,41.5 50,41.5 C60,41.5 66,44.5 67.5,49 C68.5,57 68,68 66.5,80 C65.5,90 64.5,98 64.5,105 C64.5,113 65.5,120 66,126 L34,126 C34.5,120 35.5,113 35.5,105 C35.5,98 34.5,90 33.5,80 C32,68 31.5,57 32.5,49 Z" />

      {[false, true].map((flip) => (
        <g key={String(flip)} transform={flip ? 'translate(100,0) scale(-1,1)' : undefined}>
          {/* Upper arm: deltoid cap, bicep belly, pinch at the elbow. */}
          <path d="M31,46.5 C25,47 19.5,49 16.5,54 C14.5,58 14.2,65 14.8,73 C15.2,82 17,90 18.5,95 L28,95 C28.5,88 29.5,78 30.5,68 C31.2,60 31.4,52 31,46.5 Z" />
          {/* Forearm: thick below the elbow, tapering to a narrow wrist. */}
          <path d="M18.5,93 C16.5,99 15,107 14.8,115 C14.6,122 15.5,127 16.5,131 L24,131 C25,127 25.8,121 25.8,114 C25.8,106 25.2,99 24.5,93 Z" />
          {/* Hand. */}
          <path d="M16.5,130 C15,132 14.5,135.5 15.5,138.5 C16.5,141.5 19,142.5 21,141.5 C23,140.5 24.5,137 24.5,133.5 C24.5,132 24.2,131 24,130 Z" />
          {/* Thigh: heavy at the hip, narrowing to the knee. */}
          <path d="M34,122 C33,134 33.5,148 35,162 C36,172 37,180 37.5,187 L48.5,187 C48.5,178 48.5,166 48.5,154 C48.5,142 48.5,131 48.5,122 Z" />
          {/* Shin: calf belly high, ankle narrow, then the foot. */}
          <path d="M37.5,185 C36.5,193 36.5,202 37.5,211 C38.2,218 39,225 39.5,230 L47.5,230 C47.8,222 48,210 48,198 C48,192 48,188 48,185 Z" />
          <path d="M39.5,228 C38.5,231 38.5,234 39.5,235.5 L49,235.5 L49,228 Z" />
        </g>
      ))}
    </g>
  )
}

function FrontView({ primary, secondary }: { primary: Set<Muscle>; secondary: Set<Muscle> }) {
  const p = (m: Muscle) => {
    const t = toneOf(m, primary, secondary)
    return { fill: FILL[t], fillOpacity: OPACITY[t] }
  }
  return (
    <>
      <Silhouette />
      {[false, true].map((flip) => (
        <g key={String(flip)} transform={flip ? 'translate(100,0) scale(-1,1)' : undefined}>
          {/* traps sloping from neck to shoulder */}
          <path d="M44,35 L44,45 L30,51 Q33,40 44,35 Z" {...p('traps')} />
          <ellipse cx="27.5" cy="55" rx="9" ry="8.5" {...p('front_delts')} />
          <ellipse cx="21" cy="53" rx="5.5" ry="7" {...p('side_delts')} />
          <path d="M38,47 L48.5,47 L48.5,70 Q40,71 35.5,63.5 Q34,53 38,47 Z" {...p('chest')} />
          <ellipse cx="22" cy="76" rx="6.5" ry="13" {...p('biceps')} />
          <ellipse cx="19.5" cy="110" rx="6" ry="16" {...p('forearms')} />
          <path d="M35,79 Q39,79 39,87 L39,111 Q35,115 33,107 Q31.5,92 35,79 Z" {...p('obliques')} />
          <ellipse cx="43.5" cy="124" rx="4.5" ry="6" {...p('hip_flexors')} />
          <ellipse cx="34.5" cy="135" rx="5" ry="9" {...p('abductors')} />
          <path d="M37,130 Q48,130 48,141 L47,180 Q42,186 38.5,178 Q34,155 37,130 Z" {...p('quads')} />
          <path d="M45,139 L48.5,139 L48.5,173 Q44.5,173 43.5,161 Q42.5,149 45,139 Z" {...p('adductors')} />
          <ellipse cx="42" cy="202" rx="6.5" ry="18" {...p('calves')} />
        </g>
      ))}
      {/* abs run down the midline, so they are drawn once rather than mirrored */}
      <g {...p('abs')}>
        {[78, 88, 98].map((y) => (
          <g key={y}>
            <rect x="41.5" y={y} width="7.5" height="8" rx="2.5" />
            <rect x="51" y={y} width="7.5" height="8" rx="2.5" />
          </g>
        ))}
        <rect x="41.5" y="108" width="17" height="11" rx="4" />
      </g>
    </>
  )
}

function BackView({ primary, secondary }: { primary: Set<Muscle>; secondary: Set<Muscle> }) {
  const p = (m: Muscle) => {
    const t = toneOf(m, primary, secondary)
    return { fill: FILL[t], fillOpacity: OPACITY[t] }
  }
  return (
    <>
      <Silhouette />
      {/* traps: one central diamond across the upper back */}
      <path
        d="M50,34 L40,40 L29,50 Q34,62 42,66 L50,70 L58,66 Q66,62 71,50 L60,40 Z"
        {...p('traps')}
      />
      <path d="M44,68 L56,68 L57,86 L43,86 Z" {...p('upper_back')} />
      <path d="M43.5,90 L56.5,90 L57.5,114 Q50,120 42.5,114 Z" {...p('lower_back')} />
      {[false, true].map((flip) => (
        <g key={String(flip)} transform={flip ? 'translate(100,0) scale(-1,1)' : undefined}>
          <ellipse cx="27.5" cy="55" rx="9" ry="8.5" {...p('rear_delts')} />
          <path d="M35,62 Q45,64 45,73 L45,95 Q38,99 35,88 Q32.5,74 35,62 Z" {...p('lats')} />
          <ellipse cx="22" cy="76" rx="6.5" ry="13" {...p('triceps')} />
          <ellipse cx="19.5" cy="110" rx="6" ry="16" {...p('forearms')} />
          <ellipse cx="34.5" cy="133" rx="5" ry="9" {...p('abductors')} />
          <path
            d="M37,124 Q48.5,124 48.5,139 Q48.5,152 42,155 Q35.5,152 35,140 Q35,128 37,124 Z"
            {...p('glutes')}
          />
          <path d="M38,158 Q47,158 47,168 L46,186 Q41,191 38,182 Q36,170 38,158 Z" {...p('hamstrings')} />
          <ellipse cx="42" cy="202" rx="6.5" ry="18" {...p('calves')} />
        </g>
      ))}
    </>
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
  const p = new Set(primary)
  const s = new Set(secondary)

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
        {(['front', 'back'] as const).map((view) => (
          <figure key={view} className="flex flex-col items-center gap-1">
            <svg
              viewBox="0 0 100 240"
              className="h-40 w-auto sm:h-48"
              role="img"
              aria-label={view === 'front' ? label : 'Muscle diagram, back view'}
            >
              {view === 'front' ? (
                <FrontView primary={p} secondary={s} />
              ) : (
                <BackView primary={p} secondary={s} />
              )}
            </svg>
            <figcaption className="text-[11px] uppercase tracking-wide text-subtle">
              {view}
            </figcaption>
          </figure>
        ))}
      </div>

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
