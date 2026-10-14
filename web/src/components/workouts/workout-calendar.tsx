import { groupCalendar, type CalendarItem } from '@/lib/client-calendar'
import { AssignmentRowLink, formatDay } from '@/components/workouts/assignment-list'

/**
 * A client's workouts grouped by when (lib/client-calendar.ts): today, the next two weeks, the
 * rest of a program folded away, undated ones, and the last month. The client's own Workouts
 * screen and the trainer's view of that client both use it.
 */
export function WorkoutCalendar({
  items,
  today,
  emptyMessage,
}: {
  items: CalendarItem[]
  today: string
  emptyMessage: string
}) {
  const g = groupCalendar(items, today)
  const nothing =
    g.today.length + g.comingUp.length + g.later.length + g.undated.length + g.earlier.length === 0

  if (nothing) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
        {emptyMessage}
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <Group label="Today" items={g.today} />
      <Group label="Next two weeks" items={g.comingUp} />
      {g.later.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg text-sm font-medium uppercase tracking-wide text-muted transition-colors hover:text-fg [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="transition-transform duration-200 group-open:rotate-90">
              ›
            </span>
            {`Later · ${g.later.length} ${g.later.length === 1 ? 'workout' : 'workouts'}`}
          </summary>
          <ul className="mt-2 space-y-2">
            {g.later.map((w) => (
              <Row key={w.id} item={w} />
            ))}
          </ul>
        </details>
      )}
      <Group label="No date" items={g.undated} />
      <Group label="Last 30 days" items={g.earlier} />
    </div>
  )
}

function Group({ label, items }: { label: string; items: CalendarItem[] }) {
  if (items.length === 0) return null
  return (
    <section>
      <h3 className="mb-2 text-sm font-medium uppercase tracking-wide text-muted">{label}</h3>
      <ul className="space-y-2">
        {items.map((w) => (
          <Row key={w.id} item={w} />
        ))}
      </ul>
    </section>
  )
}

function Row({ item }: { item: CalendarItem }) {
  return (
    <AssignmentRowLink
      id={item.id}
      title={item.title}
      status={item.status}
      detail={[
        item.scheduledOn ? formatDay(item.scheduledOn) : 'No date',
        item.program ? `${item.program.title}, week ${item.program.week}` : null,
        item.itemCount ? `${item.itemCount} ${item.itemCount === 1 ? 'exercise' : 'exercises'}` : null,
      ]}
    />
  )
}
