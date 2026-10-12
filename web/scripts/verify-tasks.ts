// How the to-do list is grouped for the screen (lib/task-data.ts `groupTasks`) — pure unit
// tests. The database half (who may read and write tasks) is verify-tasks.mjs.
import { groupTasks, type TaskRow } from '../src/lib/task-data'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}

const t = (id: string, dueOn: string | null, doneAt: string | null = null): TaskRow => ({
  id,
  title: id,
  dueOn,
  clientId: null,
  clientName: null,
  doneAt,
})
const TODAY = '2026-10-12'

const groups = groupTasks(
  [
    t('someday-1', null),
    t('next-week', '2026-10-19'),
    t('late-2', '2026-10-10'),
    t('today', TODAY),
    t('tomorrow', '2026-10-13'),
    t('late-1', '2026-10-01'),
    t('someday-2', null),
    t('done-early', '2026-10-05', '2026-10-06T10:00:00Z'),
    t('done-late', null, '2026-10-11T18:00:00Z'),
  ],
  TODAY,
)
const order = groups.map((g) => g.key).join(',')
const ids = (key: string) => groups.find((g) => g.key === key)?.tasks.map((x) => x.id).join(',')

ok('groups run late, today, coming, undated, done', order === 'overdue,today,upcoming,someday,done')
ok('the oldest late task is first', ids('overdue') === 'late-1,late-2')
ok('a task due today is in Today, not Overdue', ids('today') === 'today')
ok('what is coming runs soonest first', ids('upcoming') === 'tomorrow,next-week')
ok('undated tasks keep the order they were written in', ids('someday') === 'someday-1,someday-2')
ok('done tasks show the most recently finished first', ids('done') === 'done-late,done-early')
ok('a finished task is never "overdue", whatever its date', !ids('overdue')?.includes('done-early'))
ok('empty groups are dropped', groupTasks([t('x', null)], TODAY).map((g) => g.key).join() === 'someday')
ok('no tasks, no groups', groupTasks([], TODAY).length === 0)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
