// A 'use server' module may export ONLY async functions.
//
// Next enforces this when it loads the module in the SERVER graph — at runtime, in production.
// It is not a type error, `next build` does not catch it, and no RLS suite touches it. The
// failure mode is brutal and quiet: the action module throws on load, every POST to it answers
// 500, and the workout logger degrades into its offline outbox, so the client is told
// "saved on this phone — syncing…" forever while nothing reaches the database.
//
// That is exactly what happened on 2026-08-14: `export const SET_TYPES` in actions/logging.ts
// meant no set could be logged on production from the moment set types shipped, through a green
// build and 234 green assertions. This scan is cheap; that outage was not.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

let pass = 0,
  fail = 0
const ok = (label, cond) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else if (/\.tsx?$/.test(full)) out.push(full)
  }
  return out
}

const files = walk('src').filter((f) => {
  const head = readFileSync(f, 'utf8').slice(0, 200)
  return /^\s*['"]use server['"]/.test(head)
})

ok('found the server-action modules to scan', files.length > 0)

// Type-only exports are erased before Next's check runs, so they are always fine.
const TYPE_ONLY = /^export\s+(type|interface)\b/
const ASYNC_FN = /^export\s+async\s+function\s/

for (const file of files) {
  const offenders = readFileSync(file, 'utf8')
    .split('\n')
    .map((line, i) => ({ line: line.trimEnd(), n: i + 1 }))
    .filter(
      ({ line }) =>
        /^export\s/.test(line) && !TYPE_ONLY.test(line) && !ASYNC_FN.test(line),
    )

  ok(
    `${file} exports only async functions`,
    offenders.length === 0 ||
      // Print what is wrong rather than just failing a count.
      (console.log(
        offenders.map((o) => `      ${file}:${o.n}  ${o.line}`).join('\n'),
      ),
      false),
  )
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
