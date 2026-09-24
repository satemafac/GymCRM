// Branding: reading the blob, and deciding what stays readable on the accent.
//
// Pure unit tests. The accent is interpolated into a CSS custom property and used as a button
// fill with text on it, so two things matter here and neither is visible in a screenshot of
// the happy path: junk must not reach the stylesheet, and the derived foreground must
// actually be readable on whatever colour a trainer picks.
import { readBranding, readableOn, brandingCss } from '../src/lib/branding'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

// ---- reading the blob -------------------------------------------------------
ok('an empty blob yields nulls', (() => {
  const b = readBranding({})
  return b.logoUrl === null && b.accentColor === null
})())
ok('the Phase 0 default blob yields nulls', readBranding({ theme: 'dark' }).accentColor === null)
ok('null and undefined are safe', readBranding(null).logoUrl === null && readBranding(undefined).logoUrl === null)
ok(
  'a real blob is read',
  (() => {
    const b = readBranding({ logo_url: 'abc/logo', accent_color: '#4FB584', theme: 'dark' })
    return b.logoUrl === 'abc/logo' && b.accentColor === '#4FB584'
  })(),
)

// ---- junk must never reach the stylesheet ----------------------------------
// The value lands inside `--color-brand: …;`. A free-text value is a style-injection sink.
const junk = [
  'red;}body{display:none',
  'javascript:alert(1)',
  '#fff',            // 3-digit: rejected on purpose, the RPC and Zod both want 6
  '4FB584',          // missing #
  '#4FB58',          // 5 digits
  '#4FB5844',        // 7 digits
  '#GGGGGG',         // not hex
  'rgb(0,0,0)',
  '',
]
for (const v of junk) {
  ok(`rejects accent ${JSON.stringify(v)}`, readBranding({ accent_color: v }).accentColor === null)
}
ok('and so nothing junk-shaped ever reaches the CSS', brandingCss(readBranding({ accent_color: 'red;}body{display:none' }).accentColor) === '')

// ---- the CSS it does emit ---------------------------------------------------
ok('no accent emits no stylesheet at all', brandingCss(null) === '')
const css = brandingCss('#4FB584')
ok('an accent sets the brand token', css.includes('--color-brand:#4FB584'))
ok('and a matching foreground', css.includes('--color-brand-foreground:'))
ok('it touches nothing else', !/--color-(bg|card|elevated|fg|border)/.test(css))

// ---- readable foreground ----------------------------------------------------
// The failure this prevents: a pale accent with white text is a button nobody can read, and
// the trainer blames the app rather than his colour.
ok('white text on near-black', readableOn('#000000') === '#ffffff')
ok('black text on white', readableOn('#ffffff') === '#000000')
ok('black text on a bright yellow', readableOn('#FFEB3B') === '#000000')
ok('white text on a deep navy', readableOn('#0B1F3A') === '#ffffff')
ok('black text on the brand green', readableOn('#4FB584') === '#000000')
ok('white text on a dark forest green', readableOn('#14532D') === '#ffffff')
// Saturated blues are where a naive (r+g+b)/3 average puts the switch in the wrong place —
// pure blue is visually dark despite a mid-range average.
ok('white text on pure blue', readableOn('#0000FF') === '#ffffff')
ok('black text on pure green', readableOn('#00FF00') === '#000000')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
