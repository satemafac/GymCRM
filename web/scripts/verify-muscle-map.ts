// Our muscle vocabulary -> the body model's regions. Pure unit tests, no DB.
//
// The drawing is a third-party model (@plexapro/react-body-highlighter) and our vocabulary is
// pinned by a check constraint with 128 exercises mapped to it — two review rounds of which
// Terrence answered personally. The adapter between them is the thing that can silently rot:
// a muscle that maps to nothing draws nothing, and an exercise quietly stops showing what it
// works. Nobody would notice until a client asked.
import { MUSCLES, type Muscle } from '../src/lib/muscles'
import { slugsFor, secondarySlugsFor, APPROXIMATE } from '../src/lib/muscle-map-adapter'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

// ---- nothing in the vocabulary draws nothing -------------------------------
const drawsNothing = MUSCLES.filter(
  (m) => m !== 'full_body' && slugsFor([m], 'anterior').length === 0 && slugsFor([m], 'posterior').length === 0,
)
ok(
  `every muscle is drawn on at least one view (${MUSCLES.length - 1} checked)`,
  drawsNothing.length === 0,
)
if (drawsNothing.length) console.log('      undrawn:', drawsNothing.join(', '))

// ---- bilateral, or it paints invisibly -------------------------------------
// Passing the combined slug leaves the left/right halves painted over it in the base colour:
// highlighted in the markup, invisible on screen. This is the bug that cost a render cycle
// to find, so it gets an assertion.
const everySlug = [...MUSCLES.flatMap((m) => [...slugsFor([m], 'anterior'), ...slugsFor([m], 'posterior')])]
ok(
  'every emitted slug is a left-/right- variant',
  everySlug.every((s) => s.startsWith('left-') || s.startsWith('right-')),
)
ok(
  'and they come in pairs',
  everySlug.filter((s) => s.startsWith('left-')).length ===
    everySlug.filter((s) => s.startsWith('right-')).length,
)

// ---- the ones that land where you'd expect ---------------------------------
const has = (m: Muscle, side: 'anterior' | 'posterior', slug: string) =>
  slugsFor([m], side).includes(slug)

ok('chest is on the front', has('chest', 'anterior', 'left-chest'))
ok('chest is NOT on the back', slugsFor(['chest'], 'posterior').length === 0)
ok('glutes are on the back', has('glutes', 'posterior', 'left-gluteal'))
ok('glutes are NOT on the front', slugsFor(['glutes'], 'anterior').length === 0)
ok('triceps show on both views', has('triceps', 'anterior', 'left-triceps') && has('triceps', 'posterior', 'left-triceps'))
ok('calves include the soleus', has('calves', 'posterior', 'left-soleus'))

// ---- full_body lights everything -------------------------------------------
ok('full_body lights the whole front', slugsFor(['full_body'], 'anterior').length > 15)
ok('full_body lights the whole back', slugsFor(['full_body'], 'posterior').length > 15)
ok(
  'full_body wins even when listed beside another muscle',
  slugsFor(['chest', 'full_body'], 'anterior').length === slugsFor(['full_body'], 'anterior').length,
)

// ---- the three approximations are DELIBERATE -------------------------------
// The model has no lats, no side delts and no hip flexors. These assertions exist so the
// compromise stays visible: if a future model gains real regions, these fail and point at
// the adapter rather than letting the approximation quietly become permanent.
ok('exactly three muscles are approximated', APPROXIMATE.length === 3)
ok('lats fall back to the upper back', has('lats', 'posterior', 'left-upper-back'))
ok('side delts light both shoulder heads', has('side_delts', 'anterior', 'left-front-deltoids') && has('side_delts', 'posterior', 'left-back-deltoids'))
ok('hip flexors fall back to the quads', has('hip_flexors', 'anterior', 'left-quadriceps'))

// ---- primary beats secondary on a shared region ----------------------------
// Two of ours can land on one region — lats and upper_back both reach `upper-back`. Painted
// twice, the winner would be paint order rather than intent.
const shared = secondarySlugsFor(['lats'], ['upper_back'], 'posterior')
ok('a region claimed by primary is not repainted as secondary', shared.length === 0)

const distinct = secondarySlugsFor(['chest'], ['biceps'], 'anterior')
ok('an unrelated secondary muscle still paints', distinct.includes('left-biceps'))

// ---- no duplicates ---------------------------------------------------------
const dup = slugsFor(['side_delts', 'front_delts'], 'anterior')
ok('two muscles on one region emit it once', new Set(dup).size === dup.length)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
