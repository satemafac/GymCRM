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
//
//   3. (2026-10-04) Numbers frozen at save time. The draft used to be filled in once, when it
//      was offered, so changing Policies later left every agreement quoting the old number
//      and re-asked nobody. The agreement is now rendered on READ, and the database decides
//      whether to re-ask by rendering it the same way in SQL. Two renderers in two languages
//      is the risk, so the bottom of this file reads the migration and checks they agree.
import { readFileSync } from 'node:fs'
import {
  agreementTitle,
  agreementQuotes,
  renderAgreement,
  WAIVER_TEMPLATE,
} from '../src/lib/waiver-template'
import { DEFAULT_CANCELLATION_WINDOW_HOURS, DEFAULT_CREDIT_VALIDITY_DAYS } from '../src/lib/policies'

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
const draft = renderAgreement(WAIVER_TEMPLATE, { businessName: 'Untapped Potential', ...P })

ok('no placeholder survives into what a client reads', !draft.includes('{{'))
ok('the business name is substituted', draft.includes('Untapped Potential'))
ok('the cancellation window is quoted', draft.includes('24 hours'))
ok('the credit validity is quoted', draft.includes('90 days'))

// Both expiry sentences use it — the one-off package and the lapsed membership.
ok(
  'every expiry mention uses the configured validity',
  (draft.match(/90 days/g) ?? []).length === 2,
)

// ---- the numbers actually track Policies -----------------------------------
const custom = renderAgreement(WAIVER_TEMPLATE, {
  businessName: 'Iron Works',
  cancellationWindowHours: 48,
  creditValidityDays: 120,
})
ok('a changed window changes the agreement', custom.includes('48 hours'))
ok('a changed validity changes the agreement', custom.includes('120 days'))
ok('and the old defaults are gone', !custom.includes('24 hours') && !custom.includes('90 days'))

// ---- the draft stays LINKED -------------------------------------------------
// The defect this file now guards: the editor was handed a draft with the numbers already
// filled in, so the saved text said "24 hours" for ever. The draft must keep its tokens.
ok('the draft offered to the editor keeps {{cancelWindow}}', WAIVER_TEMPLATE.includes('{{cancelWindow}}'))
ok('the draft offered to the editor keeps {{validity}}', WAIVER_TEMPLATE.includes('{{validity}}'))
ok('the draft offered to the editor keeps {{business}}', WAIVER_TEMPLATE.includes('{{business}}'))

// ---- the trainer's own wording ----------------------------------------------
const plain = 'Sign here. Payments are non-refundable.'
ok('wording with no placeholders reads exactly as written', renderAgreement(plain, { businessName: 'X', ...P }) === plain)
ok(
  'a repeated placeholder is filled in every time',
  renderAgreement('{{validity}} / {{validity}}', { businessName: 'X', ...P }) === '90 days / 90 days',
)
ok(
  'a blank business name reads as "the business"',
  renderAgreement('I release {{business}}.', { businessName: '   ', ...P }) === 'I release the business.',
)

// ---- which numbers an agreement follows -------------------------------------
const q = agreementQuotes(WAIVER_TEMPLATE)
ok('the draft quotes all three live values', q.business && q.cancelWindow && q.validity)
const none = agreementQuotes(plain)
ok('plain wording quotes none of them', !none.business && !none.cancelWindow && !none.validity)
ok('no agreement quotes nothing', !agreementQuotes(null).cancelWindow && !agreementQuotes(undefined).validity)

// ---- singular/plural -------------------------------------------------------
const one = renderAgreement(WAIVER_TEMPLATE, { businessName: 'X', cancellationWindowHours: 1, creditValidityDays: 1 })
ok('one hour is not "1 hours"', one.includes('1 hour') && !one.includes('1 hours'))
ok('one day is not "1 days"', one.includes('1 day') && !one.includes('1 days'))

// ---- the substance Terrence asked for --------------------------------------
// He asked for expiry AND cancellation in one document. Both were already here; these
// assertions exist so a future tidy-up of the prose cannot quietly drop one.
ok('the agreement covers session expiry', /expire/i.test(draft))
ok('the agreement covers cancellation', /cancel/i.test(draft))
ok('the agreement covers assumption of risk', /assumption of risk/i.test(draft))
ok('the agreement covers liability', /liability/i.test(draft))

// ---- the SQL renderer says the same thing ------------------------------------
// public._agreement_as_read decides whether a save re-asks every client. If it rendered
// differently from renderAgreement — a token it doesn't know, another default, "hrs" for
// "hours" — clients would be re-asked for nothing, or worse, NOT re-asked when what they read
// changed. Read the function out of the migration and hold it to the TypeScript.
const migration = readFileSync(
  `${import.meta.dirname}/../supabase/migrations/20261004000001_agreement_tracks_policies.sql`,
  'utf8',
)
const fnStart = migration.indexOf('create or replace function public._agreement_as_read')
const sqlFn = migration.slice(fnStart, migration.indexOf('$$;', fnStart))
ok('the SQL renderer exists in the migration', fnStart >= 0 && sqlFn.length > 0)
for (const token of ['{{business}}', '{{cancelWindow}}', '{{validity}}']) {
  ok(`the SQL renderer fills in ${token}`, sqlFn.includes(`'${token}'`))
}
ok('both fall back to "the business"', sqlFn.includes("'the business'"))
ok(
  'both say hour/hours and day/days',
  ["' hour'", "' hours'", "' day'", "' days'"].every((w) => sqlFn.includes(w)),
)
ok(
  `both default the cancellation window to ${DEFAULT_CANCELLATION_WINDOW_HOURS} hours`,
  new RegExp(`else\\s+${DEFAULT_CANCELLATION_WINDOW_HOURS}\\s+end\\s+as\\s+h\\b`).test(sqlFn),
)
ok(
  `both default the credit validity to ${DEFAULT_CREDIT_VALIDITY_DAYS} days`,
  new RegExp(`else\\s+${DEFAULT_CREDIT_VALIDITY_DAYS}\\s+end\\s+as\\s+d\\b`).test(sqlFn),
)
ok('both refuse a validity under one day', /credit_validity_days'\)::integer\s*>=\s*1/.test(sqlFn))
// Same order as renderAgreement: business, then the window, then the validity.
ok(
  'both fill the tokens in the same order',
  sqlFn.indexOf("'{{business}}'") < sqlFn.indexOf("'{{cancelWindow}}'") &&
    sqlFn.indexOf("'{{cancelWindow}}'") < sqlFn.indexOf("'{{validity}}'"),
)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
