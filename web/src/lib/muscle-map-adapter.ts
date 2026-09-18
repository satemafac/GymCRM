import type { Muscle } from '@/lib/muscles'

// Our 20-muscle vocabulary -> the body model's region slugs.
//
// The diagram is drawn by @plexapro/react-body-highlighter (MIT) as of 2026-09-17. Terrence
// rejected two hand-drawn attempts — "it looks like a stick figure", then still "basic" — and
// he is right that a library built for this beats geometry I write by hand.
//
// Our vocabulary is NOT theirs, and it cannot simply be replaced: `MUSCLES` is pinned by a
// check constraint on `exercises` (20260810000001) with 128 exercises mapped to it, two
// rounds of which Terrence reviewed personally. So we keep our words and translate.
//
// TWO THINGS TO KNOW ABOUT THIS TABLE.
//
// 1. Highlighting needs the BILATERAL variants, not the combined slug. Passing `chest`
//    highlights a combined region that `left-chest`/`right-chest` then paint over in the base
//    colour — the muscle ends up in the markup as highlighted and invisible on screen. Found
//    by rendering it, not by reading the docs.
//
// 2. Three of our muscles have no region in the model, and are approximated. They are listed
//    in APPROXIMATE below so the compromise is visible rather than buried, and so a future
//    model with real regions has an obvious place to be wired in.

type Side = 'anterior' | 'posterior'

/** Both halves of a region, which is what the model needs to actually paint it. */
const both = (slug: string) => [`left-${slug}`, `right-${slug}`]

/**
 * Where each of our muscles is drawn, per view. A muscle absent from a view simply isn't
 * painted there — triceps show on the back, chest on the front, and that is correct.
 */
const MAP: Record<Muscle, { anterior?: string[]; posterior?: string[] }> = {
  chest: { anterior: both('chest') },
  front_delts: { anterior: both('front-deltoids') },
  rear_delts: { posterior: both('back-deltoids') },
  traps: { posterior: both('trapezius') },
  upper_back: { posterior: both('upper-back') },
  lower_back: { posterior: both('lower-back') },
  biceps: { anterior: both('biceps') },
  triceps: { anterior: both('triceps'), posterior: both('triceps') },
  forearms: { anterior: both('forearm'), posterior: both('forearm') },
  abs: { anterior: both('abs') },
  obliques: { anterior: both('obliques') },
  glutes: { posterior: both('gluteal') },
  quads: { anterior: both('quadriceps') },
  hamstrings: { posterior: both('hamstring') },
  adductors: { posterior: both('adductor') },
  abductors: { anterior: both('abductors') },
  calves: { posterior: [...both('calves'), ...both('soleus')] },

  // --- the three approximations -------------------------------------------
  //
  // side_delts: the model splits the shoulder into front and back only. A lateral raise
  // genuinely loads both heads, so lighting both is closer to the truth than picking one.
  side_delts: { anterior: both('front-deltoids'), posterior: both('back-deltoids') },
  // lats: no region exists. `upper-back` is the nearest — it is the wedge spreading from the
  // spine below the traps, which sits higher than the lats actually do. A pulldown lights
  // "your upper back" rather than precisely the lats. Imprecise, not misleading.
  lats: { posterior: both('upper-back') },
  // hip_flexors: no region exists. Drawn on the quads, where most anatomy charts show them.
  hip_flexors: { anterior: both('quadriceps') },

  // Lights the whole body; handled before this table is consulted.
  full_body: {},
}

/** The three our vocabulary has and the model does not. Asserted by `verify:muscle-map`. */
export const APPROXIMATE: Muscle[] = ['side_delts', 'lats', 'hip_flexors']

/** Every region slug the model knows, used to light the whole body for `full_body`. */
const ALL_SLUGS: Record<Side, string[]> = {
  anterior: [
    ...both('chest'), ...both('front-deltoids'), ...both('biceps'), ...both('triceps'),
    ...both('forearm'), ...both('abs'), ...both('obliques'), ...both('quadriceps'),
    ...both('abductors'), ...both('knees'), ...both('shins'),
  ],
  posterior: [
    ...both('trapezius'), ...both('upper-back'), ...both('lower-back'),
    ...both('back-deltoids'), ...both('triceps'), ...both('forearm'), ...both('gluteal'),
    ...both('hamstring'), ...both('adductor'), ...both('calves'), ...both('soleus'),
  ],
}

/**
 * The region slugs to light on one view for a set of our muscles.
 *
 * Deduplicated because several of ours can land on one region — side delts and front delts
 * both reach `front-deltoids`, lats and upper back both reach `upper-back`. Passing a slug
 * twice is harmless to the model but makes the caller's data misleading to read.
 */
export function slugsFor(muscles: Muscle[], side: Side): string[] {
  if (muscles.includes('full_body')) return ALL_SLUGS[side]
  const out = new Set<string>()
  for (const m of muscles) for (const slug of MAP[m]?.[side] ?? []) out.add(slug)
  return [...out]
}

/**
 * Secondary muscles minus anything already lit as primary, per view.
 *
 * Without this, a muscle that is secondary here and primary there — or two of ours colliding
 * on one approximated region — would be painted twice and the winner decided by paint order.
 * Primary wins, because that is the stronger claim about the movement.
 */
export function secondarySlugsFor(
  primary: Muscle[],
  secondary: Muscle[],
  side: Side,
): string[] {
  const lit = new Set(slugsFor(primary, side))
  return slugsFor(secondary, side).filter((s) => !lit.has(s))
}
