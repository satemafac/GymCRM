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

/** The neutral body underneath the muscles — head, limbs, torso mass. */
function Silhouette() {
  const base = 'var(--color-elevated)'
  return (
    <g fill={base}>
      <ellipse cx="50" cy="20" rx="12.5" ry="15.5" />
      <rect x="44" y="32" width="12" height="12" rx="4" />
      <rect x="32" y="44" width="36" height="82" rx="13" />
      {/* arms + legs, mirrored */}
      {[false, true].map((flip) => (
        <g key={String(flip)} transform={flip ? 'translate(100,0) scale(-1,1)' : undefined}>
          <rect x="15" y="47" width="15" height="50" rx="7.5" />
          <rect x="13" y="92" width="14" height="42" rx="7" />
          <ellipse cx="19" cy="137" rx="6" ry="6.5" />
          <rect x="33" y="120" width="16" height="70" rx="8" />
          <rect x="35" y="184" width="14" height="50" rx="7" />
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
