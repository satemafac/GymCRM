// Matching an exercise to a demo clip by its title (O17). Pure: no network, no database.
//
// The catalogue is the uploads of the channels he picked (2026-11-12 email; video_sources),
// read once and matched here, locally, against every exercise that has no video yet. A
// suggestion is only ever offered: he watches it and accepts it, or it is never attached. So
// this module's job is to put the RIGHT clip first and to offer nothing rather than a wrong
// one: a demo of the wrong movement teaches it under his name.
//
// How a title is read, from his own library (665 names) and the channels' habits:
//   * His names carry detail in brackets: "Lat Pulldown (Close Neutral Grip)". The words before
//     the bracket are the exercise and must all be in the title; the bracketed words only help.
//   * A slash offers alternatives: "Front/lat raise", "Clapping / Plyometric Push-Up". The two
//     words either side of it count as one requirement, met by either.
//   * Titles wrap the name in noise: "How To: Dumbbell Bench Press | Exercise Guide",
//     "Incline Press | Hypertrophy Technique", "#shorts". That noise is dropped before counting.
//   * Words are put in one form on both sides: "DB" is dumbbell, "push-ups" and "pushup" are
//     one word, "one-arm" is single arm, plurals are singular.
//   * Every word of the exercise must appear, except a few a title usually leaves out
//     ("standing", "barbell" in "back squat", "bodyweight" in "push-up").
//   * A title naming a different implement ("barbell" for a dumbbell exercise) is not the
//     exercise, and neither is one adding a variation ("incline" to a bench press, "Romanian" to
//     a deadlift), unless the name asks for any version ("Push up variations").
//   * Workouts, routines, podcasts and comparisons are not demos and are never offered.

export type VideoKind = 'barbell' | 'free-weight' | 'machine' | 'bodyweight' | 'mobility'

export type MatchSource = {
  id: string
  /** The channel's name ("Muscle & Strength"); its words are dropped from its own titles. */
  label: string
  /** What it is strongest for (his notes). An exercise of that kind ranks it higher. */
  prefers: VideoKind[]
}

export type MatchVideo = {
  id: string
  title: string
  sourceId: string
  durationSeconds: number | null
}

export type MatchExercise = { id: string; name: string; category: string }

export type Candidate = { videoId: string; score: number }

/** Below this a title is not offered at all. */
export const MIN_SCORE = 0.7
/** Offered at most this many per exercise at a time; "Another" walks down them. */
export const PER_EXERCISE = 3
/** A clip longer than this is a workout or a talk, not a demonstration. */
export const MAX_SECONDS = 900

// ---- words ------------------------------------------------------------------------------------

const ABBREVIATIONS: Record<string, string[]> = {
  db: ['dumbbell'],
  dbs: ['dumbbell'],
  dumbell: ['dumbbell'],
  dumbells: ['dumbbell'],
  bb: ['barbell'],
  kb: ['kettlebell'],
  kbs: ['kettlebell'],
  bw: ['bodyweight'],
  rdl: ['romanian', 'deadlift'],
  rdls: ['romanian', 'deadlift'],
  sldl: ['stiff', 'leg', 'deadlift'],
  ohp: ['overhead', 'press'],
  iso: ['isometric'],
  alt: ['alternating'],
  medball: ['medicine', 'ball'],
  // One spelling for each.
  dual: ['double'],
  flye: ['fly'],
  flyes: ['fly'],
  flies: ['fly'],
  banded: ['band'],
  bands: ['band'],
  abs: ['ab'],
  ups: ['up'],
  rev: ['reverse'],
  // His seed library's shorthand: "SA DB row", "SL RDL", "SB hamstring curl", "OH carry".
  sa: ['single', 'arm'],
  sl: ['single', 'leg'],
  sb: ['stability', 'ball'],
  oh: ['overhead'],
  ext: ['extension'],
  tri: ['tricep'],
  ham: ['hamstring'],
  hammy: ['hamstring'],
  hammie: ['hamstring'],
  bulg: ['bulgarian'],
  rot: ['rotation'],
  paloff: ['pallof'],
}

/** Two words a title may write as one, or with a hyphen: always read as the one word. */
const COMPOUNDS: [string, string, string][] = [
  ['push', 'up', 'pushup'],
  ['pull', 'up', 'pullup'],
  ['chin', 'up', 'chinup'],
  ['sit', 'up', 'situp'],
  ['step', 'up', 'stepup'],
  ['pull', 'down', 'pulldown'],
  ['push', 'down', 'pushdown'],
  ['press', 'down', 'pushdown'],
  ['dead', 'lift', 'deadlift'],
  ['dead', 'bug', 'deadbug'],
  ['face', 'pull', 'facepull'],
  ['kick', 'back', 'kickback'],
  ['pull', 'over', 'pullover'],
  ['skull', 'crusher', 'skullcrusher'],
  ['wood', 'chop', 'woodchop'],
  ['wood', 'chopper', 'woodchop'],
  ['roll', 'out', 'rollout'],
  ['body', 'weight', 'bodyweight'],
  ['kettle', 'bell', 'kettlebell'],
  ['dumb', 'bell', 'dumbbell'],
  ['bar', 'bell', 'barbell'],
  ['medicine', 'ball', 'medball'],
  ['hip', 'thrust', 'hipthrust'],
  ['good', 'morning', 'goodmorning'],
  ['mountain', 'climber', 'mountainclimber'],
  ['jumping', 'jack', 'jumpingjack'],
  ['farmer', 'walk', 'farmercarry'],
  ['farmer', 'carry', 'farmercarry'],
  ['bent', 'over', 'bentover'],
  // One ball, three names.
  ['stability', 'ball', 'stabilityball'],
  ['swiss', 'ball', 'stabilityball'],
  ['exercise', 'ball', 'stabilityball'],
  ['physio', 'ball', 'stabilityball'],
]

/** "One arm", "1-arm", "single-arm", "unilateral arm": one way of saying it. */
const SINGLE = new Set(['one', '1', 'single', 'singel'])

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'with', 'w', 'to', 'on', 'of', 'for', 'in', 'at', 'from', 'into', 'your', 'you', 'my', 'it', 'is', 'do', 'does', 'how', 'this', 'that', 'i',
])

/** Words that say what kind of video it is, not what is in it. Dropped from titles only. */
const TITLE_NOISE = new Set([
  'proper', 'form', 'exercise', 'exercises', 'guide', 'video', 'videos', 'tutorial', 'technique', 'techniques', 'tip', 'tips', 'cue', 'cues', 'demo', 'demonstration', 'explained',
  'correctly', 'correct', 'right', 'way', 'perfect', 'properly', 'hypertrophy', 'shorts', 'short', 'beginner', 'beginners', 'easy', 'quick', 'performing', 'perform', 'execution', 'instruction',
  'instructions', 'basics', 'breakdown', 'lesson', 'learn', 'master', 'mastering', 'better', 'tutorials', 'clip', 'animation', 'loop', 'official',
])

/** In a name, "any version of it": "Push up variations", "Any iso". Not required of a title. */
const NAME_ANY = new Set(['variation', 'version', 'any', 'option'])

/** Not demonstrations. A title with any of these is never offered. */
const NOT_A_DEMO = new Set([
  'workout', 'workouts', 'routine', 'routines', 'program', 'programs', 'programme', 'podcast', 'vlog', 'interview', 'episode', 'ep', 'livestream', 'live', 'stream', 'challenge',
  'minute', 'minutes', 'min', 'mins', 'follow', 'qa', 'reaction', 'reacts', 'review', 'unboxing', 'vs', 'versus', 'diet', 'meal', 'meals', 'eating', 'recipe', 'supplement', 'supplements',
  'transformation', 'giveaway', 'sale', 'announcement', 'trailer',
])

/** Asked of the viewer rather than shown to them: ranked lower, still allowed. */
const LECTURE = new Set(['mistake', 'mistakes', 'fix', 'why', 'best', 'worst', 'top', 'stop', 'never', 'myth', 'myths', 'wrong', 'should', 'avoid', 'progression', 'progressions', 'variation', 'variations', 'alternative', 'alternatives'])

/** The implement. A title naming a different one from the exercise is a different exercise. */
// "Bodyweight" counts: a bodyweight squat is not a demo of a barbell back squat.
const IMPLEMENTS = new Set(['barbell', 'dumbbell', 'kettlebell', 'cable', 'machine', 'smith', 'band', 'trx', 'landmine', 'sandbag', 'medball', 'sled', 'plate', 'ez', 'bodyweight'])

/** Words that make it a different variation when a title adds them. */
const VARIATIONS = new Set([
  'incline', 'decline', 'seated', 'lying', 'kneeling', 'single', 'alternating', 'reverse', 'close', 'wide', 'narrow', 'sumo', 'front', 'overhead', 'romanian', 'stiff', 'bulgarian',
  'goblet', 'hammer', 'preacher', 'concentration', 'spider', 'zercher', 'pause', 'paused', 'deficit', 'tempo', 'weighted', 'assisted', 'half', 'jump', 'jumping', 'isometric', 'pistol',
  'split', 'lateral', 'side', 'rear', 'high', 'low', 'elevated', 'walking', 'box', 'pin', 'floor', 'hack', 'curtsy', 'cossack', 'deep', 'partial', 'explosive', 'plyometric', 'negative',
  'eccentric', 'archer', 'diamond', 'pike', 'clapping', 'hindu', 'double', 'twisting', 'rotational', 'unilateral', 'band',
])

/** Often left out of a title though the exercise names them: a missing one costs a little. */
const IMPLIED = new Set(['standing', 'flat', 'barbell', 'bodyweight', 'standard', 'conventional', 'traditional', 'regular', 'back', 'full', 'basic', 'straight', 'bar', 'grip', 'hold', 'bentover'])

function stem(word: string): string {
  if (word.length <= 3) return word
  if (/(ss|us|is)$/.test(word)) return word // press, bus, axis
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y'
  if (/(sses|shes|ches|xes)$/.test(word)) return word.slice(0, -2)
  if (word.endsWith('s')) return word.slice(0, -1)
  return word
}

/** Lowercase words with abbreviations, compounds, "single" and plurals in one form. */
export function words(text: string): string[] {
  const raw = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\bq\s*&\s*a\b/g, ' qa ')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/\bw\//g, ' with ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

  const expanded: string[] = []
  for (const w of raw) {
    const ab = ABBREVIATIONS[w]
    if (ab) expanded.push(...ab)
    else expanded.push(stem(w))
  }

  const joined: string[] = []
  for (let i = 0; i < expanded.length; i++) {
    const w = expanded[i]
    const next = expanded[i + 1]
    const compound = next ? COMPOUNDS.find(([a, b]) => a === w && b === next) : undefined
    if (compound) {
      joined.push(compound[2])
      i++
      continue
    }
    const whole = COMPOUNDS.find(([, , c]) => c === w)
    joined.push(whole ? whole[2] : w)
  }

  // "one arm" / "1-arm" / "single-arm" → single arm (the arm or leg word stays).
  return joined.map((w, i) => (SINGLE.has(w) && (joined[i + 1] === 'arm' || joined[i + 1] === 'leg') ? 'single' : w))
}

// ---- an exercise's name -----------------------------------------------------------------------

export type NameNeeds = {
  /** Each entry must be met by ANY of its words (one word, or both sides of a slash). */
  required: string[][]
  /** Bracketed detail: a title naming it ranks higher; one leaving it out is not refused. */
  optional: Set<string>
  /** Every word the name uses, required or not. */
  all: Set<string>
  /** "Push up variations": any version will do, so a title adding one is not refused. */
  anyVersion: boolean
}

export function nameNeeds(name: string): NameNeeds {
  const bracketed = [...name.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).join(' ')
  const base = name.replace(/\([^)]*\)/g, ' ')

  const required: string[][] = []
  // Split on slashes; the word on each side of a slash is one alternative.
  const parts = base.split('/')
  // A word a title's noise would strip ("exercise ball") cannot be required of a title, nor a
  // word that means "any of them" ("Push up variations").
  const partWords = parts.map((p) => words(p).filter((w) => !STOPWORDS.has(w) && !TITLE_NOISE.has(w) && !NAME_ANY.has(w)))
  for (let i = 0; i < partWords.length; i++) {
    const ws = partWords[i]
    ws.forEach((w, j) => {
      const atLeft = i > 0 && j === 0
      if (atLeft) return // the right half of an alternative, already added with its left
      const atRight = i < partWords.length - 1 && j === ws.length - 1
      if (atRight && partWords[i + 1].length > 0) required.push([w, partWords[i + 1][0]])
      else required.push([w])
    })
  }

  const optional = new Set(words(bracketed).filter((w) => !STOPWORDS.has(w)))
  const all = new Set([...required.flat(), ...optional])
  return { required, optional, all, anyVersion: words(base).some((w) => NAME_ANY.has(w)) }
}

/** What kind of movement it is, for which channels to prefer. */
export function kindOf(exercise: Pick<MatchExercise, 'name' | 'category'>): VideoKind | null {
  const ws = new Set(words(exercise.name))
  if (ws.has('barbell') || ws.has('deadlift') || ws.has('landmine') || ws.has('smith')) return 'barbell'
  if (['cable', 'machine', 'pulldown', 'pushdown', 'sled'].some((w) => ws.has(w)) || (ws.has('leg') && ws.has('press'))) return 'machine'
  if (ws.has('dumbbell') || ws.has('kettlebell') || ws.has('ez') || ws.has('medball') || ws.has('plate')) return 'free-weight'
  if (exercise.category === 'Mobility' || ws.has('stretch') || ws.has('mobility')) return 'mobility'
  if (exercise.category === 'Core/Stability' || exercise.category === 'Cardio' || ws.has('bodyweight') || ws.has('pushup') || ws.has('pullup') || ws.has('chinup') || ws.has('plank') || ws.has('burpee')) {
    return 'bodyweight'
  }
  return null
}

// ---- a title ----------------------------------------------------------------------------------

/** A title's words after its noise and its own channel's name are gone. Null: not a demo. */
export function titleWords(title: string, sourceLabel = ''): string[] | null {
  const cleaned = title.replace(/#\w+/g, ' ')
  const ws = words(cleaned)
  if (ws.some((w) => NOT_A_DEMO.has(w))) return null
  const label = new Set(words(sourceLabel))
  return ws.filter((w) => !STOPWORDS.has(w) && !TITLE_NOISE.has(w) && !label.has(w))
}

// ---- scoring ----------------------------------------------------------------------------------

/**
 * How well a title shows the exercise, 0–1 (more with a preferred channel), or null when it
 * does not show it at all. Exported for the suite; `suggestVideos` is what the app calls.
 */
export function scoreTitle(
  needs: NameNeeds,
  exerciseKind: VideoKind | null,
  video: MatchVideo,
  source: MatchSource | undefined,
): number | null {
  if (video.durationSeconds != null && video.durationSeconds > MAX_SECONDS) return null
  const tw = titleWords(video.title, source?.label)
  if (!tw || tw.length === 0) return null
  const title = new Set(tw)

  let score = 1
  for (const group of needs.required) {
    if (group.some((w) => title.has(w))) continue
    // A missing word refuses the title unless titles habitually leave it out.
    if (group.length === 1 && IMPLIED.has(group[0])) score -= 0.08
    else return null
  }

  const exerciseImplements = [...needs.all].filter((w) => IMPLEMENTS.has(w))
  for (const w of title) {
    if (needs.all.has(w)) continue
    if (IMPLEMENTS.has(w)) {
      // Another implement: a different exercise. None named: the title is just more specific.
      if (exerciseImplements.length > 0) return null
      score -= 0.1
    } else if (VARIATIONS.has(w)) {
      // A variation the name does not ask for is a different exercise: a Romanian deadlift is
      // not a demo of "Deadlift", nor a goblet or front squat of "Barbell Back Squat". Unless
      // any version will do ("Push up variations").
      if (!needs.anyVersion) return null
      score -= 0.1
    }
    else if (LECTURE.has(w)) score -= 0.12
    else if (/^\d+$/.test(w)) score -= 0.04
    else score -= 0.05
  }

  // Bracketed detail the title also names ("close grip") lifts it above the plain one.
  for (const w of needs.optional) if (title.has(w) && !needs.required.some((g) => g.includes(w))) score += 0.04

  if (video.durationSeconds != null) {
    if (video.durationSeconds <= 120) score += 0.03
    else if (video.durationSeconds > 600) score -= 0.25
    else if (video.durationSeconds > 300) score -= 0.12
  }
  if (source && exerciseKind && source.prefers.includes(exerciseKind)) score += 0.08

  return Math.round(score * 1000) / 1000
}

/**
 * The best few clips for each exercise, best first. `seen` holds what each exercise was already
 * offered (accepted, turned down or still waiting), which is never offered again.
 */
export function suggestVideos(
  exercises: MatchExercise[],
  videos: MatchVideo[],
  sources: MatchSource[],
  seen: Map<string, Set<string>> = new Map(),
  perExercise = PER_EXERCISE,
): Map<string, Candidate[]> {
  const sourceById = new Map(sources.map((s) => [s.id, s]))
  const duration = new Map(videos.map((v) => [v.id, v.durationSeconds ?? 9999]))

  // An index from each title word to the videos that use it, so an exercise is only scored
  // against titles that share its rarest required word rather than all ten thousand.
  const index = new Map<string, MatchVideo[]>()
  for (const v of videos) {
    const tw = titleWords(v.title, sourceById.get(v.sourceId)?.label)
    if (!tw) continue
    for (const w of new Set(tw)) {
      const list = index.get(w)
      if (list) list.push(v)
      else index.set(w, [v])
    }
  }

  const out = new Map<string, Candidate[]>()
  for (const ex of exercises) {
    const needs = nameNeeds(ex.name)
    // The pool: titles with the rarest required word (either side of a slash), skipping words
    // titles leave out.
    const groups = needs.required.filter((g) => !(g.length === 1 && IMPLIED.has(g[0])))
    if (groups.length === 0) continue
    const pools = groups.map((g) => g.flatMap((w) => index.get(w) ?? []))
    const pool = pools.reduce((a, b) => (b.length < a.length ? b : a))
    if (pool.length === 0) continue

    const kind = kindOf(ex)
    const skip = seen.get(ex.id) ?? new Set<string>()
    const scored: Candidate[] = []
    for (const v of new Set(pool)) {
      if (skip.has(v.id)) continue
      const score = scoreTitle(needs, kind, v, sourceById.get(v.sourceId))
      if (score != null && score >= MIN_SCORE) scored.push({ videoId: v.id, score })
    }
    // Best first; among equals the shorter clip, then a stable order.
    scored.sort((a, b) => b.score - a.score || duration.get(a.videoId)! - duration.get(b.videoId)! || a.videoId.localeCompare(b.videoId))
    if (scored.length) out.set(ex.id, scored.slice(0, perExercise))
  }
  return out
}
