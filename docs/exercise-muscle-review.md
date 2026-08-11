# Exercise muscle mapping — trainer review sheet

**For Terrence, 2026-08-11.** The app now shows a muscle diagram on every exercise (the Hevy-style screen from the demo). The muscles were mapped from the exercise names in your library — mostly unambiguous, but the list below is where a second opinion actually changes what a client sees. Everything else (about 110 of the 127) is standard and needs no review.

Answer only the ones you care about; anything you skip keeps its current mapping.

## 1. Names I couldn't identify — I guessed

These are your shorthand and I had to infer the movement. **Highest value to correct.**

| Exercise | What I assumed | Currently shows |
|---|---|---|
| **Rockies** | some kind of rotational core drill | Obliques (+ abs) |
| **Cable delt fly** | a *rear*-delt fly on cables | Rear delts (+ upper back, side delts) |
| **KB stability series** | overhead/loaded-carry shoulder stability work | Front delts (+ abs, forearms) |
| **Bracing** | a static abdominal bracing drill | Abs (+ obliques) |
| **KB drag** | plank drag-through | Abs (+ obliques, front delts) |
| **Redlight greenlight** | reactive sprint/agility game | Quads (+ glutes, calves) |
| **Any iso** | a catch-all placeholder | Full body |

If "Cable delt fly" is actually a **lateral** raise on cables, it should be **side delts** — that's the one most likely to be wrong.

## 2. Judgment calls — defensible either way

| Exercise | Currently | The alternative |
|---|---|---|
| **Battle rope** | Front delts primary | Full body — it's conditioning more than a shoulder exercise |
| **Hang clean** | Traps + quads primary | Full body — it's a power movement, not a muscle-builder |
| **Chin up variations** | Lats primary, biceps secondary | Biceps as co-primary (chin-ups are far more biceps than pull-ups) |
| **Leg raise over KB** | Hip flexors primary | Abs primary — it's filed under Mobility, so I treated it as a hip drill |
| **Knee drops** | Hip flexors primary | Obliques / lower back, if it's the supine rotation drill |
| **SL stand with manipulation** | Glutes primary | Calves + abductors, if the point is ankle/balance rather than hip |
| **Rev hyper** | Lower back + glutes | Glutes + hamstrings, with lower back secondary |

## 3. One thing to decide about Mobility

For the 17 Mobility exercises, the highlighted muscle is the one being **stretched or opened**, not worked — Pigeon lights the glutes, Downward dog lights the hamstrings, 90/90 lights the hip flexors. The label above the diagram says "Primary:".

I think this is right (it shows a client where they should feel it), but if you'd rather mobility drills read differently, say so and we'll label them "Target area" instead of "Primary".

## 4. Already fixed

**Renegade row** appears twice in your sheet (Upper Body *and* Stability). The two copies had drifted to different muscles; both now include **obliques**, since rowing one-handed from a plank is mostly resisting rotation. A test now enforces that any exercise listed in two categories maps identically.

---

### How to apply your answers
Corrections go into a migration alongside `20260811000001_exercise_muscle_corrections.sql`, which updates both the live rows and the seed source so they can never disagree. Tell me the changes in plain English ("Rockies is a lateral med-ball throw") and I'll map them.
