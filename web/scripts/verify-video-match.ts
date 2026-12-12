// Suggested demo videos (O17) — pure: how a title is read and matched to an exercise, and how
// YouTube's answers are read. No network, no database.
//
// The catalogue below is written the way the six channels title their uploads ("How To: …",
// "… | Exercise Guide", "… | Hypertrophy Technique", "#shorts", silent loops named for the move),
// with the traps they set: workouts, comparisons, podcasts, a day of eating, another implement,
// another variation. Each exercise is built so the wrong rule would pick a different clip.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  kindOf,
  MAX_SECONDS,
  MIN_SCORE,
  nameNeeds,
  PER_EXERCISE,
  scoreTitle,
  suggestVideos,
  titleWords,
  words,
  type MatchSource,
  type MatchVideo,
} from '../src/lib/video-match'
import { mapChannel, mapUploadsPage, mapVideos, parseChannelHandle, parseIsoDuration, videoLink, videosUrl, withoutKey, channelUrl, uploadsUrl } from '../src/lib/youtube'
import { youtubeEmbed } from '../src/lib/video'

let pass = 0
let fail = 0
const ok = (label: string, cond: boolean, got?: unknown) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : `   got: ${JSON.stringify(got)}`}`)
}

// ---- words ------------------------------------------------------------------------------------
ok('push-ups, pushups and push up are one word', ['Push-Ups', 'pushups', 'Push Up'].every((t) => words(t).join() === 'pushup'))
ok('DB, BB, KB, RDL, SA, SL are spelled out', words('SA DB row').join(' ') === 'single arm dumbbell row' && words('SL RDL').join(' ') === 'single leg romanian deadlift' && words('KB swing').join(' ') === 'kettlebell swing')
ok('one-arm, 1-arm and single-arm read the same', ['One-Arm Cable Row', '1-arm cable row', 'Single Arm Cable Row'].every((t) => words(t).join(' ') === 'single arm cable row'))
ok('a stability ball by any name', ['Swiss Ball Crunch', 'Stability Ball Crunch', 'Exercise Ball Crunch', 'SB crunch'].every((t) => words(t).join(' ') === 'stabilityball crunch'))
ok('plurals are singular (squats, presses, flyes, lunges)', words('Squats Presses Flyes Lunges').join(' ') === 'squat press fly lunge')
ok('his older shorthand: "Leg ext", "Tri kickback", "Ham curl", "Bulg split squat", "Paloff rot"',
  words('Leg ext').join(' ') === 'leg extension' && words('Tri kickback').join(' ') === 'tricep kickback' && words('Ham curl machine').join(' ') === 'hamstring curl machine'
  && words('Bulg split squat').join(' ') === 'bulgarian split squat' && words('Paloff rot').join(' ') === 'pallof rotation')
ok('"Push up variations" asks for a push-up, not a video called "variations"', JSON.stringify(nameNeeds('Push up variations').required) === '[["pushup"]]' && JSON.stringify(nameNeeds('Any iso').required) === '[["isometric"]]')

// ---- an exercise's name -----------------------------------------------------------------------
const lat = nameNeeds('Lat Pulldown (Close Neutral Grip)')
ok('bracketed detail is optional: the exercise is "lat pulldown"', JSON.stringify(lat.required) === '[["lat"],["pulldown"]]' && lat.optional.has('close') && lat.optional.has('neutral'), lat)
ok('a slash is either side of it: "Front/lat raise" needs front OR lat, and raise',
  JSON.stringify(nameNeeds('Front/lat raise').required) === '[["front","lat"],["raise"]]' && JSON.stringify(nameNeeds('Clapping / Plyometric Push-Up').required) === '[["clapping","plyometric"],["pushup"]]')
ok('what kind of movement: barbell, machine, free weight, bodyweight, mobility',
  kindOf({ name: 'Barbell Back Squat', category: 'Lower Body' }) === 'barbell' && kindOf({ name: 'Lat Pulldown', category: 'Upper Body' }) === 'machine'
  && kindOf({ name: 'SA DB row', category: 'Upper Body' }) === 'free-weight' && kindOf({ name: 'Push-Up', category: 'Upper Body' }) === 'bodyweight'
  && kindOf({ name: '90/90 Hip Switch', category: 'Mobility' }) === 'mobility')

// ---- the catalogue ------------------------------------------------------------------------------
const S = (id: string, label: string, prefers: MatchSource['prefers']): MatchSource => ({ id, label, prefers })
const sources = [
  S('tn', 'T Nation', ['barbell', 'free-weight']),
  S('ms', 'Muscle & Strength', ['machine', 'free-weight']),
  S('sh', 'Scott Herman Fitness', []),
  S('rp', 'Renaissance Periodization', ['barbell', 'machine', 'free-weight']),
  S('db', 'DAREBEE', ['bodyweight', 'mobility']),
  S('cm', 'Calisthenicmovement', ['bodyweight', 'mobility']),
]
let n = 0
const V = (title: string, sourceId: string, durationSeconds: number | null): MatchVideo => ({ id: `vid${String(++n).padStart(8, '0')}`, title, sourceId, durationSeconds })
const cat = {
  dbBench: V('How To: Dumbbell Bench Press', 'sh', 95),
  inclineDb: V('Incline Dumbbell Bench Press | Exercise Guide', 'ms', 70),
  bbBench: V('Barbell Bench Press - Technique', 'tn', 40),
  versus: V('Dumbbell vs Barbell Bench Press: Which Is Better?', 'sh', 600),
  chestWorkout: V('FULL Chest Workout (Dumbbells Only)', 'sh', 900),
  // Same title and length as DAREBEE's below, and an earlier id: only the channel's strength
  // (bodyweight) can put DAREBEE's first.
  shPushUp: V('Push Up', 'sh', 15),
  pushUps: V('Push-Ups', 'db', 15),
  // Would match on every word: only "not a demo" keeps these out.
  pushUpWorkout: V('Push-Up Workout', 'db', 60),
  gobletVsFront: V('Goblet Squat vs Front Squat', 'tn', 60),
  perfectPushUp: V('Perfect Push Up: Do it right!', 'sh', 150),
  pullUp: V('How To Do A Pull Up (Beginner Progression)', 'cm', 300),
  // Nearly the same length, the plain one shorter: only the bracketed "close grip" can rank the other first.
  rpPulldown: V('Lat Pulldown | Hypertrophy Technique', 'rp', 90),
  closePulldown: V('Close Grip Lat Pulldown', 'ms', 100),
  goblet: V('Goblet Squat #shorts', 'tn', 25),
  jumpSquat: V('Jump Squat', 'db', 12),
  bwSquat: V('Bodyweight Squat', 'db', 12),
  backSquat: V('Barbell Back Squat | Proper Form', 'sh', 250),
  rdl: V('Romanian Deadlift (RDL) - Muscle & Strength', 'ms', 80),
  saRow: V('Single Arm Dumbbell Row', 'ms', 60),
  cableRow: V('One-Arm Cable Row', 'ms', 60),
  bentRow: V('Bent Over Barbell Row', 'tn', 45),
  ballCrunch: V('Swiss Ball Crunch', 'db', 15),
  frontRaise: V('Front Raise', 'ms', 50),
  plank: V('Plank Hold', 'db', 20),
  eating: V('Full Day of Eating', 'rp', 1200),
  podcast: V('RP Podcast Ep. 12 - Bench Press Q&A', 'rp', 3600),
  mistakes: V('5 Bench Press Mistakes', 'tn', 400),
  swing: V('Kettlebell Swing', 'tn', 30),
  russianSwing: V('Russian Kettlebell Swing', 'ms', 40),
  pullApart: V('Band Pull Apart', 'ms', 35),
  longPress: V('Bench Press Seminar', 'tn', 1800),
  inclinePushUp: V('Incline Push-Up', 'db', 20),
}
const videos = Object.values(cat)
const ex = (id: string, name: string, category = 'Upper Body') => ({ id, name, category })
const exercises = [
  ex('flatDb', 'Dumbbell Flat Bench Press'),
  ex('inclineDb', 'Incline DB bench'),
  ex('bench', 'Bench Press'),
  ex('pushup', 'Push-Up'),
  ex('pullup', 'Bodyweight Pull-Up (Overhand Wide Grip)'),
  ex('lat', 'Lat Pulldown (Close Neutral Grip)'),
  ex('goblet', 'Goblet Squat', 'Lower Body'),
  ex('squat', 'Squat', 'Lower Body'),
  ex('backSquat', 'Barbell Back Squat', 'Lower Body'),
  ex('rdl', 'RDL', 'Lower Body'),
  ex('saRow', 'SA DB row'),
  ex('bentRow', 'Barbell Bent-Over Row (Overhand)'),
  ex('crunch', 'Stability Ball Crunch', 'Core/Stability'),
  ex('frontLat', 'Front/lat raise'),
  ex('plank', 'Plank', 'Core/Stability'),
  ex('swing', 'Kettlebell Swing', 'Lower Body'),
  ex('pullApart', 'Banded Pull-Apart'),
  ex('nothing', 'Turkish Get-Up'),
  ex('deadlift', 'Deadlift', 'Lower Body'),
  ex('pushVariations', 'Push up variations'),
]
const picks = suggestVideos(exercises, videos, sources)
const first = (id: string) => picks.get(id)?.[0]?.videoId
const offered = (id: string) => (picks.get(id) ?? []).map((c) => c.videoId)
const name = (vid: string | undefined) => videos.find((v) => v.id === vid)?.title

ok('"Dumbbell Flat Bench Press" gets the dumbbell bench press ("flat" is usually left out)', first('flatDb') === cat.dbBench.id, name(first('flatDb')))
ok('…and never the incline version: a variation it does not ask for is another exercise', !offered('flatDb').includes(cat.inclineDb.id), offered('flatDb').map(name))
ok('"Incline DB bench" gets the incline one, and never the flat one (incline is required)', first('inclineDb') === cat.inclineDb.id && !offered('inclineDb').includes(cat.dbBench.id), offered('inclineDb').map(name))
ok('"Bench Press" gets the plain bench press first, the mistakes video at most below it', first('bench') === cat.bbBench.id && offered('bench').indexOf(cat.mistakes.id) !== 0, offered('bench').map(name))
ok('"Push-Up" gets DAREBEE\'s silent loop first (bodyweight is its strength), over the same clip from the catch-all', first('pushup') === cat.pushUps.id && offered('pushup')[1] === cat.shPushUp.id, offered('pushup').map(name))
ok('"Bodyweight Pull-Up (Overhand Wide Grip)" gets Calisthenicmovement\'s pull-up', first('pullup') === cat.pullUp.id, offered('pullup').map(name))
ok('"Lat Pulldown (Close Neutral Grip)": the close-grip clip outranks the plain one', first('lat') === cat.closePulldown.id && offered('lat')[1] === cat.rpPulldown.id, offered('lat').map(name))
ok('"Goblet Squat" gets the goblet squat, and no other squat', JSON.stringify(offered('goblet')) === JSON.stringify([cat.goblet.id]), offered('goblet').map(name))
ok('"Squat" gets the plain squat, never the jump or goblet squat', first('squat') === cat.bwSquat.id && !offered('squat').includes(cat.jumpSquat.id) && !offered('squat').includes(cat.goblet.id), offered('squat').map(name))
ok('"Deadlift" is never offered a Romanian deadlift', !offered('deadlift').includes(cat.rdl.id), offered('deadlift').map(name))
ok('"Push up variations" takes any version: the incline push-up too', offered('pushVariations').includes(cat.inclinePushUp.id) && first('pushVariations') === cat.pushUps.id, offered('pushVariations').map(name))
ok('"Barbell Back Squat" gets the back squat, never the bodyweight or goblet squat',
  first('backSquat') === cat.backSquat.id && !offered('backSquat').includes(cat.bwSquat.id) && !offered('backSquat').includes(cat.goblet.id), offered('backSquat').map(name))
ok('"RDL" gets the Romanian deadlift (the channel\'s own name is not counted against it)', first('rdl') === cat.rdl.id)
ok('"SA DB row" gets the single-arm dumbbell row, never the cable one', first('saRow') === cat.saRow.id && !offered('saRow').includes(cat.cableRow.id), offered('saRow').map(name))
ok('"Barbell Bent-Over Row (Overhand)" gets the bent-over row', first('bentRow') === cat.bentRow.id)
ok('"Stability Ball Crunch" gets the Swiss ball crunch', first('crunch') === cat.ballCrunch.id)
ok('"Front/lat raise" gets the front raise', first('frontLat') === cat.frontRaise.id)
ok('"Plank" gets the plank hold', first('plank') === cat.plank.id)
ok('"Kettlebell Swing" gets the plain swing before the Russian one', first('swing') === cat.swing.id && offered('swing')[1] === cat.russianSwing.id, offered('swing').map(name))
ok('"Banded Pull-Apart" gets "Band Pull Apart"', first('pullApart') === cat.pullApart.id)
ok('an exercise with no clip on these channels is offered nothing rather than something', !picks.has('nothing'))

const everything = [...picks.values()].flat().map((c) => c.videoId)
ok('a workout, a comparison, a podcast, a day of eating or a 30-minute seminar is never offered to anything',
  [cat.chestWorkout, cat.versus, cat.podcast, cat.eating, cat.longPress, cat.pushUpWorkout, cat.gobletVsFront].every((v) => !everything.includes(v.id)))
ok(`at most ${PER_EXERCISE} per exercise, each at least ${MIN_SCORE}`, [...picks.values()].every((l) => l.length <= PER_EXERCISE && l.every((c) => c.score >= MIN_SCORE)))
const again = suggestVideos([ex('pushup', 'Push-Up')], videos, sources, new Map([['pushup', new Set([cat.pushUps.id])]]))
ok('a clip already offered for an exercise is never offered again (the next one moves up)', again.get('pushup')?.[0]?.videoId === cat.shPushUp.id)
ok(`a clip longer than ${MAX_SECONDS / 60} minutes is not a demonstration`, scoreTitle(nameNeeds('Bench Press'), null, cat.longPress, sources[0]) === null)
ok('"Q&A" in a title reads as a Q&A, not a demo', titleWords('Bench Press Q&A') === null)

// ---- his own libraries: every exercise can be found by a clip named for it ----------------------
const docs = join(__dirname, '..', '..', 'docs')
const seed = JSON.parse(readFileSync(join(docs, 'exercise-library-seed.json'), 'utf8')) as { categories: Record<string, string[]> }
const v2 = JSON.parse(readFileSync(join(docs, 'exercise-library-v2.json'), 'utf8')) as { sections: { subsections: { exercises: { name: string; category: string }[] }[] }[] }
const library = [
  ...Object.entries(seed.categories).flatMap(([category, names]) => names.map((nm) => ({ name: nm, category }))),
  ...v2.sections.flatMap((s) => s.subsections.flatMap((ss) => ss.exercises)),
]
const unfindable = library.filter((e) => {
  const needs = nameNeeds(e.name)
  if (needs.required.length === 0) return true
  const score = scoreTitle(needs, kindOf(e), { id: 'x0000000000', title: e.name, sourceId: 'sh', durationSeconds: 60 }, sources[2])
  return score == null || score < MIN_SCORE
})
ok(`every one of his ${library.length} library names matches a clip titled exactly that (no name is made of words a title would drop)`, unfindable.length === 0, unfindable.map((e) => e.name).slice(0, 10))

// ---- YouTube's answers --------------------------------------------------------------------------
ok('ISO durations: 45 s, 1:05, 2 h, a live "P0D", nonsense', parseIsoDuration('PT45S') === 45 && parseIsoDuration('PT1M5S') === 65 && parseIsoDuration('PT2H') === 7200
  && parseIsoDuration('P0D') === 0 && parseIsoDuration('P1DT1S') === 86401 && parseIsoDuration('PT') === null && parseIsoDuration('1:05') === null && parseIsoDuration(65) === null)
ok('a channel by handle gives its id and uploads playlist', JSON.stringify(mapChannel({ items: [{ id: 'UCabcdefghijklmnopqrstuv', snippet: { title: 'T Nation' }, contentDetails: { relatedPlaylists: { uploads: 'UUabcdefghijklmnopqrstuv' } } }] }))
  === '{"channelId":"UCabcdefghijklmnopqrstuv","uploads":"UUabcdefghijklmnopqrstuv","title":"T Nation"}')
ok('no channel, or a malformed one, is nothing', mapChannel({ items: [] }) === null && mapChannel({}) === null && mapChannel({ items: [{ id: 'UC"><script>', contentDetails: { relatedPlaylists: { uploads: 'x' } } }] }) === null)
const page = mapUploadsPage({ nextPageToken: 'CDIQAA', items: [{ contentDetails: { videoId: 'abcdefghijk' } }, { contentDetails: { videoId: 'short' } }, { contentDetails: { videoId: 'abcdefghij"' } }, { contentDetails: {} }] })
ok('an uploads page keeps only real video ids, and its next-page token', JSON.stringify(page) === '{"videoIds":["abcdefghijk"],"next":"CDIQAA"}', page)
const vids = mapVideos({
  items: [
    { id: 'aaaaaaaaaaa', snippet: { title: '  Goblet\u0000 Squat\n#shorts ', publishedAt: '2024-01-02T03:04:05Z', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT25S' }, status: { privacyStatus: 'public', embeddable: true }, player: { embedWidth: '480', embedHeight: '853' } },
    { id: 'bbbbbbbbbbb', snippet: { title: 'Bench Press', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT1M' }, status: { privacyStatus: 'public', embeddable: false }, player: { embedWidth: '480', embedHeight: '270' } },
    { id: 'ccccccccccc', snippet: { title: 'Squat', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT1M', contentRating: { ytRating: 'ytAgeRestricted' } }, status: { privacyStatus: 'public' } },
    { id: 'ddddddddddd', snippet: { title: 'Row', liveBroadcastContent: 'live' }, contentDetails: { duration: 'P0D' }, status: { privacyStatus: 'public' } },
    { id: 'eeeeeeeeeee', snippet: { title: 'Curl' }, contentDetails: { duration: 'PT30S' }, status: { privacyStatus: 'unlisted' } },
    { id: 'not-an-id', snippet: { title: 'Lunge' } },
    { id: 'fffffffffff', snippet: { title: '   ' } },
    { id: 'ggggggggggg', snippet: { title: 'x'.repeat(400) }, status: { privacyStatus: 'public' } },
  ],
})
const by = (id: string) => vids.find((v) => v.id === id)
ok('a Short is upright from its own player size; a 16:9 one is not', by('aaaaaaaaaaa')?.portrait === true && by('bbbbbbbbbbb')?.portrait === false)
ok('a title is stripped of control characters and spaces, and capped at 300', by('aaaaaaaaaaa')?.title === 'Goblet Squat #shorts' && by('ggggggggggg')?.title.length === 300)
ok('not embeddable, age-restricted, live and unlisted videos are all marked out of bounds',
  by('bbbbbbbbbbb')?.embeddable === false && by('ccccccccccc')?.restricted === true && by('ddddddddddd')?.restricted === true && by('eeeeeeeeeee')?.restricted === true && by('aaaaaaaaaaa')?.restricted === false)
ok('a video without a real id or a title is dropped', !by('not-an-id') && !by('fffffffffff') && vids.length === 6)
ok('the stored link frames a Short as a Short, and plays through the embed allowlist',
  videoLink('aaaaaaaaaaa', true) === 'https://youtube.com/shorts/aaaaaaaaaaa' && youtubeEmbed(videoLink('aaaaaaaaaaa', true))?.portrait === true
  && youtubeEmbed(videoLink('bbbbbbbbbbb', false))?.embedUrl.startsWith('https://www.youtube-nocookie.com/embed/bbbbbbbbbbb') === true)
let threw = false
try {
  videoLink('javascript:x', false)
} catch {
  threw = true
}
ok('a link is never built from anything but a video id', threw)
const vu = new URL(videosUrl(['aaaaaaaaaaa', 'bad id', 'bbbbbbbbbbb'], 'KEY'))
ok('a details request names only real ids and asks for the player size', vu.searchParams.get('id') === 'aaaaaaaaaaa,bbbbbbbbbbb' && vu.searchParams.get('part')?.includes('player') === true && vu.searchParams.get('maxWidth') === '480')
ok('requests read a channel by handle and a page by token; the key never survives into what is logged',
  new URL(channelUrl('@Tnation', 'KEY')).searchParams.get('forHandle') === '@Tnation' && new URL(uploadsUrl('UUx', 'KEY', 'tok')).searchParams.get('pageToken') === 'tok'
  && !withoutKey(uploadsUrl('UUx', 'SECRET')).includes('SECRET'))

// ---- a studio's own channel, from what the trainer pastes (O17 step 2) ------------------------------
ok('the link he sent reads as its handle, share code and all',
  parseChannelHandle('https://youtube.com/@untappedpotentialperformance?si=I1SgDTUXvvyCQCfX') === '@untappedpotentialperformance')
ok('so do www., m., no scheme, a /videos tab, a bare @handle and a bare name',
  parseChannelHandle('www.youtube.com/@RenaissancePeriodization/videos') === '@RenaissancePeriodization'
  && parseChannelHandle('https://m.youtube.com/@darebees') === '@darebees'
  && parseChannelHandle('  @calimove ') === '@calimove' && parseChannelHandle('Tnation') === '@Tnation')
ok('a /channel/UC… link, a video link, another site, a too-short handle and nothing are refused',
  parseChannelHandle('https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv') === null
  && parseChannelHandle('https://youtu.be/dQw4w9WgXcQ') === null
  && parseChannelHandle('https://www.youtube.com/watch?v=dQw4w9WgXcQ') === null
  && parseChannelHandle('https://evil.example/@untappedpotentialperformance') === null
  && parseChannelHandle('@ab') === null && parseChannelHandle('') === null && parseChannelHandle(undefined) === null)

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
