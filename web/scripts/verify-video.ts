// YouTube link parsing — pure unit tests, no DB.
//
// This is the guard on what goes inside an iframe. A `video_url` is typed by a trainer and
// rendered to their clients, so the parser's most important job is saying NO: anything it
// does not recognise as YouTube must come back null and be rendered as a plain link instead.
// `isSafeExternalUrl` only rules out `javascript:`; it would pass https://anything.example
// straight into a frame on our own origin.
import { youtubeEmbed, EMBED_SANDBOX } from '../src/lib/video'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

// ---- the two shapes actually in his library --------------------------------
const share = youtubeEmbed('https://youtu.be/hWrcGjjd9VU')
ok('youtu.be share link resolves', share?.id === 'hWrcGjjd9VU')
ok('a share link is landscape', share?.portrait === false)

const short = youtubeEmbed('https://youtube.com/shorts/V5nsKpBvTpU')
ok('shorts link resolves', short?.id === 'V5nsKpBvTpU')
ok('a Short is portrait', short?.portrait === true)

// ---- the shapes that will turn up eventually -------------------------------
ok(
  'classic watch?v= resolves',
  youtubeEmbed('https://www.youtube.com/watch?v=hWrcGjjd9VU')?.id === 'hWrcGjjd9VU',
)
ok(
  'watch with extra params still resolves',
  youtubeEmbed('https://www.youtube.com/watch?v=hWrcGjjd9VU&t=30s&feature=share')?.id ===
    'hWrcGjjd9VU',
)
ok('m. mobile host resolves', youtubeEmbed('https://m.youtube.com/watch?v=hWrcGjjd9VU')?.id === 'hWrcGjjd9VU')
ok('an /embed/ url resolves', youtubeEmbed('https://www.youtube.com/embed/hWrcGjjd9VU')?.id === 'hWrcGjjd9VU')
ok(
  'a share link with a timestamp resolves',
  youtubeEmbed('https://youtu.be/hWrcGjjd9VU?t=42')?.id === 'hWrcGjjd9VU',
)

// ---- the embed URL itself ---------------------------------------------------
const e = youtubeEmbed('https://youtu.be/hWrcGjjd9VU')!
ok('embeds via the no-cookie host', e.embedUrl.startsWith('https://www.youtube-nocookie.com/embed/'))
ok('related videos are restricted', e.embedUrl.includes('rel=0'))
ok('plays inline rather than hijacking fullscreen on iOS', e.embedUrl.includes('playsinline=1'))
ok('the id is in the path, not a query param we could be tricked on', e.embedUrl.includes('/embed/hWrcGjjd9VU?'))

// ---- the iframe sandbox -------------------------------------------------------
// Shipped 2026-09-17 without allow-same-origin, so the player ran with an opaque origin and
// every demo video stayed black — reported 2026-10-04, reproduced side by side in a browser
// (the same two videos played the moment the token was added). Typecheck, lint, a green
// suite and a clean build all passed over it; a parse test cannot see a frame that never
// starts, so the attribute itself is asserted here.
const sandbox = new Set(EMBED_SANDBOX.split(/\s+/))
ok("the player may run its scripts", sandbox.has('allow-scripts'))
ok("the player keeps YouTube's own origin (without it the frame stays black)", sandbox.has('allow-same-origin'))
ok(
  'the player can never navigate the client away from their workout',
  ![...sandbox].some((t) => t.startsWith('allow-top-navigation')),
)
ok('the player cannot submit forms', !sandbox.has('allow-forms'))
// allow-same-origin is safe ONLY because the frame is never our own origin: it lets YouTube
// keep YouTube's origin and grants it nothing of ours. Pin the host that makes that true.
ok(
  "the frame is always YouTube's no-cookie host, never this app's origin",
  new URL(e.embedUrl).hostname === 'www.youtube-nocookie.com',
)

// ---- everything it must REFUSE ---------------------------------------------
const refuses = [
  ['null', null],
  ['empty string', ''],
  ['not a url at all', 'hWrcGjjd9VU'],
  ['javascript: scheme', 'javascript:alert(1)'],
  ['data: scheme', 'data:text/html,<script>alert(1)</script>'],
  ['a non-YouTube host', 'https://vimeo.com/123456789'],
  ['an attacker-controlled host', 'https://evil.example/embed/hWrcGjjd9VU'],
  ['a lookalike host', 'https://youtube.com.evil.example/watch?v=hWrcGjjd9VU'],
  ['a YouTube url with no video', 'https://www.youtube.com/'],
  ['a channel page', 'https://www.youtube.com/@someone'],
  ['a watch url missing v=', 'https://www.youtube.com/watch?list=PL123'],
  ['an id of the wrong length', 'https://youtu.be/tooshort'],
  ['an id with illegal characters', 'https://youtu.be/abcdefghij!'],
] as const

for (const [label, input] of refuses) {
  ok(`refuses ${label}`, youtubeEmbed(input) === null)
}

// A subdomain of youtube.com is still YouTube; a domain *ending* in youtube.com is not.
ok(
  'www. and m. are stripped, not pattern-matched',
  youtubeEmbed('https://www.youtube.com/watch?v=hWrcGjjd9VU') !== null &&
    youtubeEmbed('https://notyoutube.com/watch?v=hWrcGjjd9VU') === null,
)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
