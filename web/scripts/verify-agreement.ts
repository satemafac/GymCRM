// The client agreement's title and draft — pure unit tests, no DB.
//
// Two things here can go wrong silently and only surface in front of a client:
//
//   1. A title hardcoded to one facility. Terrence suggested "Untapped Potential Client
//      Membership Agreement" on 2026-09-09; the platform is multi-tenant, so we take the
//      shape and derive the name. A regression here is invisible until the second trainer
//      signs up and finds someone else's business on their own document.
//
//   2. An un-substituted placeholder, or worse, a number that disagrees with Policies. The
//      draft quotes the trainer's own cancellation window and credit validity. "{{validity}}"
//      shipping to a client reads as a broken app; "90 days" shipping while Policies says 120
//      is a term the client agreed to that the app does not honour — which is the harder
//      problem, because nothing looks wrong.
import { agreementTitle, waiverDraft, WAIVER_TEMPLATE } from '../src/lib/waiver-template'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const P = { cancellationWindowHours: 24, creditValidityDays: 90 }

// ---- title -----------------------------------------------------------------
ok(
  'the title is derived from the tenant',
  agreementTitle('Untapped Potential') === 'Untapped Potential Client Membership Agreement',
)
ok(
  'a different tenant gets their own name',
  agreementTitle('Iron Works Frederick') === 'Iron Works Frederick Client Membership Agreement',
)
ok('a blank name degrades to the bare document name', agreementTitle('') === 'Client Membership Agreement')
ok('whitespace is not a business name', agreementTitle('   ') === 'Client Membership Agreement')
ok(
  'no facility name is baked into the template itself',
  !/untapped/i.test(WAIVER_TEMPLATE),
)

// ---- substitution ----------------------------------------------------------
const draft = waiverDraft('Untapped Potential', P)

ok('no placeholder survives into the draft', !draft.includes('{{'))
ok('the business name is substituted', draft.includes('Untapped Potential'))
ok('the cancellation window is quoted', draft.includes('24 hours'))
ok('the credit validity is quoted', draft.includes('90 days'))

// Both expiry sentences use it — the one-off package and the lapsed membership.
ok(
  'every expiry mention uses the configured validity',
  (draft.match(/90 days/g) ?? []).length === 2,
)

// ---- the numbers actually track Policies -----------------------------------
const custom = waiverDraft('Iron Works', { cancellationWindowHours: 48, creditValidityDays: 120 })
ok('a changed window changes the agreement', custom.includes('48 hours'))
ok('a changed validity changes the agreement', custom.includes('120 days'))
ok('and the old defaults are gone', !custom.includes('24 hours') && !custom.includes('90 days'))

// ---- singular/plural -------------------------------------------------------
const one = waiverDraft('X', { cancellationWindowHours: 1, creditValidityDays: 1 })
ok('one hour is not "1 hours"', one.includes('1 hour') && !one.includes('1 hours'))
ok('one day is not "1 days"', one.includes('1 day') && !one.includes('1 days'))

// ---- the substance Terrence asked for --------------------------------------
// He asked for expiry AND cancellation in one document. Both were already here; these
// assertions exist so a future tidy-up of the prose cannot quietly drop one.
ok('the agreement covers session expiry', /expire/i.test(draft))
ok('the agreement covers cancellation', /cancel/i.test(draft))
ok('the agreement covers assumption of risk', /assumption of risk/i.test(draft))
ok('the agreement covers liability', /liability/i.test(draft))

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
