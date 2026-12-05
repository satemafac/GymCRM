# Periodization spec — from Terrence, 2026-11-12

The input for **O9** (programs that progress themselves; [build-phases.md](build-phases.md),
"His call, 2026-11-07" and "His email, 2026-11-12"). He sent it by email on 2026-11-12 after the
call, compiled with Gemini: "I'm not sure why it added the code in there but if it helps you, then
great." Sections 1–4 are his content, transcribed; §5 is our review and the scope we recommend. The
numbers in §1–§4 are his to confirm — §5.2 lists where they disagree with themselves.

Tempo is written **E-P-C-P**: eccentric seconds, bottom pause, concentric seconds, top pause; **X**
means explosive, maximal intent.

## 1. Phase prescriptions (one block of N weeks)

Applied to the primary compound lifts. Accessories scale down by about 10–15% intensity and add 2–4
reps (but see the different accessory rule in §4).

| Phase | Sets | Reps | Intensity (% 1RM) | Target RPE (RIR) | Rest (s) | Tempo | Weekly progression (w = 1…N) |
|---|---|---|---|---|---|---|---|
| Anatomical adaptation / GPP | 2–3 | 12–15 | 55–65% | 6–7 (3–4) | 60–90 | 3-1-1-0 | sets +1 at w = ceil(N/2); load flat or +2.5% |
| Work capacity | 3–5 | 12–20 | 50–65% | 7–8 (2–3) | 30–60 | 2-0-1-0 | rest −5 s per week, or reps +2 per week |
| Hypertrophy (accumulation) | 3–5 | 8–12 | 65–78% | 7–9 (1–3) | 90–150 | 3-0-1-0 | sets +1 at w = 2 and 3 (up to 5); RIR −1 per week until deload |
| Basic strength | 4–5 | 4–6 | 80–87% | 8–8.5 (1.5–2) | 180–240 | 2-0-1-0 | intensity +2.5% per week; reps hold or −1 |
| Max strength (transmutation) | 3–6 | 1–3 | 88–95% | 8.5–9.5 (0.5–1.5) | 240–360 | 2-0-X-0 | intensity +2.5% per week; reps −1 every 2 weeks |
| Triphasic: eccentric | 3–4 | 3–5 | 75–82% | 8 (2) | 180–240 | 5-0-1-0 | keep the 5 s eccentric; intensity +2% per week |
| Triphasic: isometric | 3–4 | 3–5 | 78–85% | 8 (2) | 180–240 | 2-4-1-0 | keep a 4 s pause at the sticking point; intensity +2% per week |
| Triphasic: concentric | 3–4 | 2–4 | 82–90% | 8–9 (1–2) | 180–300 | 1-0-X-0 | no pauses or slow eccentrics; intensity +2.5% per week |
| Power / speed-strength | 4–6 | 2–5 | 30–65% | 6–7 (max velocity) | 120–180 | 1-0-X-0 | load fixed (or +2.5% max); end the set if bar speed drops >10% |
| Peaking / realization | 2–3 | 1–2 | 92–98% | 9–9.5 (0.5–1) | 300+ | 2-0-X-0 | sets −40–50% from the previous block; intensity held at 93–97% |
| Deload / active recovery | 2 | 5–8 | 50–60% | 5 (5) | 90–120 | 2-0-1-0 | one-week reset: sets = 0.5 × previous, intensity = 0.85 × previous |

## 2. Periodization models (over T weeks)

1. **Linear.** T split into three equal stages, volume down and intensity up: weeks 1–T/3 at
   4×10 @ 70%; T/3+1–2T/3 at 4×6 @ 80%; 2T/3+1–T at 4×3 @ 90%.
2. **Block.** A 50% accumulation / 35% transmutation / 15% realization split, minimum three weeks a
   block, a one-week deload every fourth week when T ≥ 8. His 12-week example: weeks 1–5
   hypertrophy 4×8–10 @ 70–75%; week 6 deload 2×6 @ 60%; weeks 7–10 max strength 4×3–5 @ 83–90%;
   weeks 11–12 peaking 3×1–2 @ 92–96%.
3. **Triphasic.** Three equal blocks, sets and reps steady, tempo changing, then a peaking taper:
   eccentric 4×4 @ 78–82% (5-0-1-0); isometric 4×4 @ 80–85% (2-4-1-0); concentric 3×3 @ 85–90%
   (1-0-X-0).
4. **Daily undulating (DUP).** Changes by day within a week, not by week; the rotation repeats
   weekly with +1.5–2.5% load. Day 1 hypertrophy 4×8–10 @ 72% (rest 120 s); day 2 power 5×3 @ 65%
   (rest 150 s, 1-0-X-0); day 3 strength 4×4 @ 84% (rest 240 s).
5. **Weekly undulating (WUP).** By week number mod 3: volume week 4×10 @ 70%; moderate 4×6 @ 80%;
   heavy 5×3 @ 88%. Each repeat cycle adds 2.5% to all three.
6. **Conjugate / concurrent.** Fixed effort methods, no phases, any T; variations rotate every 1–3
   weeks. Day 1 max-effort upper and day 2 max-effort lower: work up to 1×1–3 @ 90–95% (RPE 9.5),
   then 3×5 @ 75% back-off; day 3 dynamic-effort upper 8×3 @ 50–60% plus bands or chains (rest
   45–60 s, 1-0-X-0); day 4 dynamic-effort lower 10×2 @ 50–60% plus bands or chains (rest 60 s,
   1-0-X-0). Accessories every day: 3–4×10–15 @ RPE 8–9.
7. **Reverse linear.** Linear inverted: 4×4–6 @ 85%; then 4×8–10 @ 75%; then 4×12–15 @ 65%.
8. **Step loading (3:1).** By week number mod 4: 3×8 @ 75%; 4×8 @ 77.5%; 4×8 @ 80%; deload 2×6 @
   65%.
9. **Wave loading (within one workout).** Six sets in two waves: 5 @ 78%, 3 @ 84%, 1 @ 90%; then
   5 @ 81%, 3 @ 87%, 1 @ 93%.

## 3. The JSON he sent

As sent (four models), with line breaks the email inserted inside values repaired:

```json
{
  "periodization_models": {
    "block_periodization": {
      "label": "Block Periodization",
      "allocation_ratios": [
        { "phase": "hypertrophy", "ratio": 0.50, "sets": 4, "reps": [8, 10], "intensity_1rm": [0.70, 0.75], "rest_sec": 120, "tempo": "3-0-1-0" },
        { "phase": "max_strength", "ratio": 0.35, "sets": 4, "reps": [3, 5], "intensity_1rm": [0.83, 0.90], "rest_sec": 240, "tempo": "2-0-X-0" },
        { "phase": "peaking", "ratio": 0.15, "sets": 2, "reps": [1, 2], "intensity_1rm": [0.92, 0.96], "rest_sec": 300, "tempo": "2-0-X-0" }
      ],
      "auto_deload_every_n_weeks": 4,
      "deload_override": { "sets": 2, "reps": [5, 6], "intensity_1rm": [0.55, 0.60], "rest_sec": 90 }
    },
    "daily_undulating": {
      "label": "Daily Undulating (DUP)",
      "day_rotation": [
        { "day_index": 1, "focus": "hypertrophy", "sets": 4, "reps": [8, 10], "intensity_1rm": 0.72, "rest_sec": 120, "tempo": "3-0-1-0" },
        { "day_index": 2, "focus": "power", "sets": 5, "reps": [3, 3], "intensity_1rm": 0.65, "rest_sec": 150, "tempo": "1-0-X-0" },
        { "day_index": 3, "focus": "strength", "sets": 4, "reps": [4, 4], "intensity_1rm": 0.84, "rest_sec": 240, "tempo": "2-0-X-0" }
      ],
      "weekly_intensity_increment": 0.02
    },
    "triphasic": {
      "label": "Triphasic Periodization",
      "allocation_ratios": [
        { "phase": "eccentric", "ratio": 0.33, "sets": 4, "reps": [3, 5], "intensity_1rm": [0.78, 0.82], "rest_sec": 180, "tempo": "5-0-1-0" },
        { "phase": "isometric", "ratio": 0.33, "sets": 4, "reps": [3, 5], "intensity_1rm": [0.80, 0.85], "rest_sec": 210, "tempo": "2-4-1-0" },
        { "phase": "concentric", "ratio": 0.34, "sets": 3, "reps": [2, 4], "intensity_1rm": [0.85, 0.90], "rest_sec": 240, "tempo": "1-0-X-0" }
      ]
    },
    "linear_periodization": {
      "label": "Linear Periodization",
      "allocation_ratios": [
        { "phase": "endurance_hypertrophy", "ratio": 0.33, "sets": 3, "reps": [10, 12], "intensity_1rm": [0.65, 0.72], "rest_sec": 90, "tempo": "2-0-1-0" },
        { "phase": "basic_strength", "ratio": 0.33, "sets": 4, "reps": [5, 6], "intensity_1rm": [0.78, 0.84], "rest_sec": 180, "tempo": "2-0-1-0" },
        { "phase": "max_strength", "ratio": 0.34, "sets": 4, "reps": [2, 4], "intensity_1rm": [0.86, 0.92], "rest_sec": 240, "tempo": "2-0-X-0" }
      ]
    }
  }
}
```

## 4. How the engine applies it (his description)

1. **Input:** a model, a duration in weeks, and exercises tagged **primary** (compound lifts) or
   **accessory** (isolation and machine work).
2. **Week allocation:** duration × each phase's ratio, rounded to whole weeks, maps every week to a
   phase.
3. **Tier scaling:** primary exercises take the phase's sets, reps, intensity and rest as written.
   Accessories take sets = max(2, primary sets − 1), reps = primary reps + 4 (capped at 15–20), and
   RPE 8 instead of a percentage.

## 5. Our review (2026-11-12)

### 5.1 What the app holds today

A workout row (`workout_template_items`) has **sets** (a number), **reps** and **weight** (free
text), **rest** in seconds, notes and a superset label. Nothing holds a **tempo**, a **target RPE /
RIR** or an **intensity (% 1RM)**, and nothing marks an exercise **primary or accessory**. A
percentage becomes a weight only with the client's max for that exercise. The app already estimates
one from their logged sets (Epley, `lib/exercise-stats.ts`), so a client with history can be shown
"70% · about 185 lb", and a new client sees the percentage and the RPE until they have logged it.

*Since 2026-11-19 (20261119000001): rows hold tempo, % of max and target RPE, every copy carries
them, and the player shows the load from the client's best estimated max of the last 90 days. The
tier is not built; it waits for the engine and question 4 below.*

### 5.2 Where the spec disagrees with itself — to settle with him

1. **Linear:** the prose says 4×10 @ 70% → 4×6 @ 80% → 4×3 @ 90%; the JSON says 3×10–12 @ 65–72% →
   4×5–6 @ 78–84% → 4×2–4 @ 86–92%, with different rests.
2. **Block:** "at least three weeks a block", yet the 12-week example's peaking block is two weeks.
   "A deload every fourth week" (the JSON's `auto_deload_every_n_weeks: 4` means weeks 4, 8 and 12),
   yet the example has a single deload, in week 6. And 50/35/15 of 12 weeks is 6 / 4.2 / 1.8, which
   with a deload week cannot round to whole weeks without a rule for who gives up the week.
3. **Peaking sets:** 3 in the 12-week example, 2 in the JSON, 2–3 in the phase table.
4. **Accessories:** "10–15% less intensity, 2–4 more reps" (§1) or "one set fewer (minimum 2), four
   more reps (capped at 15–20), RPE 8" (§4)?
5. **Ranges:** most prescriptions are ranges (4×8–10 @ 70–75%). Over a block, should the engine
   start at the low end of the load and climb (and the reps fall), or print the range and let the
   client choose?
6. **Triphasic's "followed by a peaking taper":** how long, and at what numbers?

### 5.3 What rules alone cannot do

- "End the set if bar speed drops more than 10%" needs a velocity tracker; the app cannot measure
  bar speed. It can only say it in the notes.
- Conjugate's "rotate exercise variations every 1–3 weeks" and "work up to" a heavy single are
  choices made on the day, and bands or chains are equipment. This is where a model (AI) earns its
  place, later.
- Wave loading gives each set of an exercise its own reps and load. Today every set of a row is the
  same, so this needs per-set prescriptions first.

### 5.4 Recommended first version of O9

- **Rows gain** tempo, intensity (% 1RM) and target RPE, plus a primary/accessory tier (defaulted by
  category, changeable per row).
- **A deterministic engine** applies his JSON-shaped config (the §3 shape, extended to cover them)
  to a **Program**: he writes week 1's exercises, picks a model and a length, sees every week's
  sets, reps, intensity, rest and tempo as a preview, and applies it. Every row stays editable
  after.
- **Covered models:** linear, reverse linear, block, triphasic, weekly undulating and step loading,
  which all change by week; and daily undulating, which changes by day within the week.
- **Later:** wave loading (needs per-set prescriptions) and conjugate (needs exercise rotation, an
  AI job).
- **The load shown to a client** is the percentage of their estimated max where they have one,
  otherwise the percentage and the RPE.
- **No AI in the first version.** His numbers are fixed tables, and an engine that follows them
  exactly is easier to trust and check than a model that paraphrases them.

### 5.5 His answers to §5.2 (email, 2026-11-25)

The six questions are settled. His words are in quotes; these are now the engine's rules.

1. **Linear:** the first version, **4×10 @ 70% → 4×6 @ 80% → 4×3 @ 90%**. "The point is just that as
   volume increases, intensity increases and both display that progression."
2. **Block:** **a deload every 4th week**, and a block can be as short as **3 weeks**.
3. **Peaking:** a phase of **about 2 weeks**, with volume down **30–70%** and intensity up, "to work
   around progressive fatigue". It is defined by that drop rather than by a set count, so peaking
   sets = previous block's sets × (0.3 to 0.7), rounded and never below 1.
4. **Accessories:** **10–15% lighter, 2–4 more reps** (the §1 rule, not §4's).
5. **Ranges climb across the weeks:** **reps from the high end to the low end, intensity from the
   low end to the high end.** 4×8–10 @ 70–75% over a block is 10 reps @ 70% in week 1 and 8 @ 75%
   in the last.
6. **Triphasic's taper** is the peaking phase of answer 3.

He also confirmed (same email) the **block length: 6 weeks by default, sometimes 8**.

So O9's engine has no open questions. Wave loading (per-set prescriptions) and conjugate (exercise
rotation) stay out of the first version as §5.4 recommends.

### 5.6 Two more answers (email, 2026-12-02)

Asked on 2026-11-30, after the engine shipped:

1. **Block length: 8 weeks by default, with the deload in week 4.** "Please add the deload to Week 4
   and switch to an 8-week default structure." An 8-week block is 3 weeks accumulation, the deload,
   2 weeks max strength, 2 weeks peaking. A new program now starts at 8 weeks. Shorter block programs
   still have no deload: at 6 weeks a week-4 deload would leave no week for max strength.
2. **Max strength is 1–3 reps @ 88–95%** (the §1 phase table), not the 12-week example's 4×3–5 @
   83–90%. The engine's max-strength phase is 4 × 3 → 1 @ 88 → 95%, so the app and the
   spreadsheet's Phases tab agree.
