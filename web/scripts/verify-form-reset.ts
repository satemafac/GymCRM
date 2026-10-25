// What a form shows after its action has run is what it will post next — a static check of
// every component, no browser.
//
// React 19 resets a <form action> once its action has run, refused or not, by calling the
// form's own reset() after it has written every field. Controlled inputs and textareas come
// through (React keeps their defaults in step with their values); a controlled select falls
// back to its first option and a controlled checkbox or radio to where it started, while state
// still holds the choice — and the next submit posts what the screen shows. On 2026-10-25 a
// refused rename left an exercise one Save from being re-filed under "Upper Body", and a
// refused weekly booking came back with "Repeat weekly" unticked over the weekly fields.
//
// The rules: a controlled select is `Select` (components/ui/form), which keeps its options'
// defaults in step; a form with a controlled checkbox or radio cancels the reset.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

/** Every opening `<tag …>` in a TSX source, attributes and all. Braces are counted, so the
 *  `=>` of an onChange inside an attribute does not end the tag early. */
function openingTags(source: string, tag: string): { text: string; line: number }[] {
  const found: { text: string; line: number }[] = []
  for (const m of source.matchAll(new RegExp(`<${tag}(?=[\\s/>])`, 'g'))) {
    let depth = 0
    let i = m.index + m[0].length
    for (; i < source.length; i++) {
      const c = source[i]
      if (c === '{') depth++
      else if (c === '}') depth--
      else if (c === '>' && depth === 0) break
    }
    found.push({ text: source.slice(m.index, i + 1), line: source.slice(0, m.index).split('\n').length })
  }
  return found
}
const controlled = (tagText: string) => /\svalue=\{/.test(tagText)
const checkedBy = (tagText: string) => /\schecked=\{/.test(tagText)

// ---- the scanner itself (a check that matches nothing passes everything) -----------------
const sample = `
  <select id="a" value={kind} onChange={(e) => setKind(e.target.value)} className={selectClass}>
  <select id="b" name="interval" defaultValue="month">
  <Select id="c" value={kind} onChange={(e) => setKind(e.target.value)}>
  <select
    id="d"
    onChange={(e) => (e.target.value > '' ? setX(e.target.value) : null)}
    value={x}
  >
  <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} />
  <input type="checkbox" name="ok" defaultChecked />
`
const sampleSelects = openingTags(sample, 'select')
ok('the scanner finds both lower-case selects and skips the Select', sampleSelects.length === 3)
ok(
  'it reads a controlled select whose value comes after an arrow function, even one with a > in it',
  sampleSelects.filter((t) => controlled(t.text)).map((t) => t.text.match(/id="(\w)"/)?.[1]).join() === 'a,d',
)
ok('defaultValue is not a value', !controlled(sampleSelects[1].text))
ok(
  'it tells a controlled checkbox from a defaultChecked one',
  openingTags(sample, 'input').filter((t) => checkedBy(t.text)).length === 1,
)

// ---- every component ---------------------------------------------------------------------
const src = join(__dirname, '..', 'src')
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx'))
// The primitive is the one place a bare controlled select belongs.
const PRIMITIVE = join('components', 'ui', 'form.tsx')

const bareSelects: string[] = []
const unguardedChecks: string[] = []
let selects = 0
for (const file of files) {
  const source = readFileSync(join(src, file), 'utf8')
  selects += (source.match(/<Select(?=[\s>])/g) ?? []).length
  if (file !== PRIMITIVE) {
    for (const t of openingTags(source, 'select')) if (controlled(t.text)) bareSelects.push(`${file}:${t.line}`)
  }
  const checks = openingTags(source, 'input').filter((t) => checkedBy(t.text))
  if (checks.length && !/\sonReset=\{/.test(source)) unguardedChecks.push(`${file}:${checks[0].line}`)
}

ok(`the scan reached the components (${files.length} files)`, files.length > 100)
ok(`and found the controlled selects it should (${selects} Select)`, selects >= 13)
ok(
  `every controlled select is Select, which survives the reset${bareSelects.length ? ` — ${bareSelects.join(', ')}` : ''}`,
  bareSelects.length === 0,
)
ok(
  `every form with a controlled checkbox or radio cancels the reset${unguardedChecks.length ? ` — ${unguardedChecks.join(', ')}` : ''}`,
  unguardedChecks.length === 0,
)

// ---- the primitive does what it says -----------------------------------------------------
const primitive = readFileSync(join(src, PRIMITIVE), 'utf8')
ok(
  "Select keeps each option's default in step with its value, after every render",
  /useLayoutEffect\(\(\) => \{\s*for \(const option of ref\.current\?\.options \?\? \[\]\) option\.defaultSelected = option\.value === String\(value\)\s*\}\)/.test(
    primitive,
  ),
)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
