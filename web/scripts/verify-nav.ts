// Where everything lives (lib/nav.ts) — pure unit tests, no browser.
//
// One list per role, rendered as the phone's bottom bar and as the desktop's grouped sidebar
// (O11). The rules worth holding: the phone bar never passes six and never reshuffles under
// his thumb, every destination is reachable somewhere, the right item lights up, and no entry
// points at a page that does not exist.
import { existsSync } from 'node:fs'
import {
  PHONE_MAX,
  clientNav,
  phoneItems,
  resolveActive,
  sidebarGroups,
  trainerNav,
  type NavItem,
} from '../src/lib/nav'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}
const keys = (items: NavItem[]) => items.map((i) => i.key).join(',')

const trainer = trainerNav({ activity: 2, messages: 3, tasks: 4 })
const client = clientNav({ activity: 0, messages: 1, hasProgramming: true, hasNutrition: true })
const inPerson = clientNav({ activity: 0, messages: 0, hasProgramming: false, hasNutrition: false })

// ---- the phone bar -----------------------------------------------------------
ok(`the trainer's phone bar holds at most ${PHONE_MAX}`, phoneItems(trainer).length <= PHONE_MAX)
ok(
  'and keeps the order he has used since July',
  keys(phoneItems(trainer)) === 'today,clients,workouts,checkins,alerts,schedule',
)
ok(`a client's phone bar holds at most ${PHONE_MAX}`, phoneItems(client).length <= PHONE_MAX)
ok('an in-person client has no Workouts anywhere', !inPerson.some((i) => i.key === 'workouts'))
ok('a client who tracks has Nutrition on the phone bar, right after Workouts', keys(phoneItems(client)).startsWith('today,workouts,nutrition'))
ok('and an in-person client does not — for now it follows Workouts', !inPerson.some((i) => i.key === 'nutrition'))

// ---- the desktop sidebar (O11) -----------------------------------------------
const groups = sidebarGroups(trainer)
ok('the trainer sidebar is grouped Main, then Manage', groups.map((g) => g.label).join(',') === 'Main,Manage')
ok(
  'Main is the day-to-day: today, clients, check-ins, nutrition, tasks, messages, activity',
  keys(groups[0].items) === 'today,clients,checkins,nutrition,tasks,messages,alerts',
)
ok('Manage is what he sets up: workouts, schedule, business', keys(groups[1].items) === 'workouts,schedule,business')
ok(
  'every trainer destination is in the sidebar exactly once',
  keys(groups.flatMap((g) => g.items)).split(',').sort().join() === keys(trainer).split(',').sort().join(),
)
ok('a client’s sidebar is one group — no "Main" heading over five links', sidebarGroups(client).length === 1)

// ---- Messages for the trainer (O10) ------------------------------------------
const messages = trainer.find((i) => i.key === 'messages')
ok('the trainer has a Messages destination', !!messages)
ok('it carries the unread count', messages?.badge === 3)
ok('and it stays off the full phone bar (the header icon covers the phone)', messages?.phone === false)

// ---- Tasks (O12) -------------------------------------------------------------
const tasks = trainer.find((i) => i.key === 'tasks')
ok('the trainer has Tasks, in the main group like HubFit’s', tasks?.group === 'main')
ok('it carries the count of tasks due', tasks?.badge === 4)
ok('and announces it as due, not unread', tasks?.badgeNoun === 'due' && messages?.badgeNoun === undefined)
ok('a client has no Tasks — a to-do list that names clients is staff-only', !client.some((i) => i.key === 'tasks'))

// ---- Nutrition for the trainer (O18) ------------------------------------------
const nutrition = trainer.find((i) => i.key === 'nutrition')
ok('the trainer has a Nutrition destination, in the main group', nutrition?.group === 'main')
ok('off the full phone bar — Today carries a card for it', nutrition?.phone === false)
ok('at the same link as the client’s, which shows each their own side', nutrition?.href === '/dashboard/nutrition' && client.find((i) => i.key === 'nutrition')?.href === nutrition?.href)

// ---- integrity ---------------------------------------------------------------
for (const [who, items] of [
  ['trainer', trainer],
  ['client', client],
] as const) {
  const hrefs = items.map((i) => i.href)
  ok(`${who}: no two destinations share a link`, new Set(hrefs).size === hrefs.length)
  const missing = hrefs.filter((h) => !existsSync(`${import.meta.dirname}/../src/app${h}/page.tsx`))
  ok(`${who}: every link has a page behind it${missing.length ? ` (missing ${missing})` : ''}`, missing.length === 0)
}

// ---- which item is lit -------------------------------------------------------
const lit = (path: string) => trainer.find((i) => i.href === resolveActive(trainer, path))?.key
ok('the index lights Today', lit('/dashboard') === 'today')
ok('a child route never lights Today (exact match)', lit('/dashboard/alerts') === 'alerts')
ok('a client’s page keeps Clients lit', lit('/dashboard/clients/3f2b') === 'clients')
ok('the exercise library keeps Workouts lit — it hangs off it', lit('/dashboard/library') === 'workouts')
ok('so does a program, built from workouts (O4)', lit('/dashboard/programs/3f2b') === 'workouts')
ok('a conversation keeps Messages lit', lit('/dashboard/messages/3f2b') === 'messages')
ok('business settings light Business', lit('/dashboard/business') === 'business')
ok('the nutrition roster lights Nutrition', lit('/dashboard/nutrition') === 'nutrition')
ok('a page that is no destination lights nothing', lit('/dashboard/profile') === undefined)
ok('a look-alike path is not a match', lit('/dashboard/clientsx') === undefined)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
