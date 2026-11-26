// Where everything lives — one list per role, rendered two ways.
//
// The phone gets a fixed bottom bar, which holds six at most: at 11px labels a 375px screen
// leaves ~54px of text room per tab, and "Check-ins" only just fits. The desktop gets a
// sidebar, which has room for every destination, grouped the way Terrence liked in HubFit
// (2026-10-04, O11): a main group for the day-to-day — clients, check-ins, messages — and a
// manage group for what he sets up.
//
// Before this, both were the same six-item list, so the phone's ceiling was the desktop's too:
// Messages had no place in the trainer's nav at all. Now a destination is one entry here, with
// a group for the sidebar and a flag for whether it earns one of the phone's six slots.
//
// Pure, so `verify:nav` can hold the rules without a browser.

export type NavKey =
  | 'today'
  | 'clients'
  | 'checkins'
  | 'tasks'
  | 'messages'
  | 'alerts'
  | 'workouts'
  | 'nutrition'
  | 'schedule'
  | 'business'

export type NavGroup = 'main' | 'manage'

export type NavItem = {
  key: NavKey
  href: string
  label: string
  group: NavGroup
  /** One of the phone's six bottom-bar slots. Everything is in the desktop sidebar. */
  phone: boolean
  /** A count. Rendered as a badge and folded into the accessible name. */
  badge?: number
  /**
   * What the count counts, for that accessible name: "Messages, 3 unread", but "Tasks, 2 due" —
   * a screen reader announcing two unread tasks is describing something that does not exist.
   */
  badgeNoun?: string
  /**
   * Match this href exactly, never as a prefix. Set on index routes: `/dashboard` is a
   * destination, not a section, and prefix-matching it made it claim every child route
   * that wasn't itself a tab (`/dashboard/library` lit up "Today").
   */
  exact?: boolean
  /**
   * Extra path prefixes this item owns. A screen reached FROM an item should keep it lit —
   * the exercise library hangs off Workouts, so standing in it you are still "in" Workouts.
   */
  owns?: string[]
}

/** The phone bottom bar's hard ceiling. */
export const PHONE_MAX = 6

export const GROUP_LABELS: Record<NavGroup, string> = {
  main: 'Main',
  manage: 'Manage',
}

// The order is the phone bar's order, which he has been using since July — do not reshuffle it.
// The sidebar takes each group's items in this same order.
export function trainerNav({
  activity,
  messages,
  tasks,
}: {
  activity: number
  messages: number
  /** Open tasks due today or earlier. */
  tasks: number
}): NavItem[] {
  return [
    // exact: /dashboard is the index. Without this it prefix-matches every child route.
    { key: 'today', href: '/dashboard', label: 'Today', group: 'main', phone: true, exact: true },
    { key: 'clients', href: '/dashboard/clients', label: 'Clients', group: 'main', phone: true },
    // The library and programs are reached from Workouts (its Training tabs) and feed it, so
    // they keep Workouts lit — you are still inside programming.
    { key: 'workouts', href: '/dashboard/workouts', label: 'Workouts', group: 'manage', phone: true, owns: ['/dashboard/library', '/dashboard/programs'] },
    { key: 'checkins', href: '/dashboard/check-ins', label: 'Check-ins', group: 'main', phone: true },
    // Every client's logging at once (O18). On a phone it is a card on Today — the bar is full.
    { key: 'nutrition', href: '/dashboard/nutrition', label: 'Nutrition', group: 'main', phone: false },
    // His to-do list (O12). On a phone it is reached from Today, which carries the same count.
    { key: 'tasks', href: '/dashboard/tasks', label: 'Tasks', group: 'main', phone: false, badge: tasks, badgeNoun: 'due' },
    // Not on the phone bar, which is full: there it is the header's message icon, with the same
    // badge. On the desktop it is where HubFit puts it, beside clients and check-ins.
    { key: 'messages', href: '/dashboard/messages', label: 'Messages', group: 'main', phone: false, badge: messages },
    { key: 'alerts', href: '/dashboard/alerts', label: 'Activity', group: 'main', phone: true, badge: activity },
    // The calendar of sessions (O19); its setup screen (locations, availability, packages) stays lit.
    { key: 'schedule', href: '/dashboard/schedule', label: 'Schedule', group: 'manage', phone: true, owns: ['/dashboard/scheduling'] },
    // The phone reaches this from the header's storefront icon.
    { key: 'business', href: '/dashboard/business', label: 'Business', group: 'manage', phone: false },
  ]
}

// An in-person client loses Workouts entirely — they book sessions and check in, and the
// programming is sold separately. Hiding it is the cosmetic half; the real gate is RLS
// (20260822000003), which returns zero template rows to the same client.
export function clientNav({
  activity,
  messages,
  hasProgramming,
  hasNutrition = false,
  hasSessions = true,
}: {
  activity: number
  messages: number
  hasProgramming: boolean
  /** Tracking what they eat (O7) — today the same clients as Workouts. */
  hasNutrition?: boolean
  /** Trains in sessions with the trainer. An online client does not (O29), so home is "Today". */
  hasSessions?: boolean
}): NavItem[] {
  return [
    { key: 'today', href: '/dashboard', label: hasSessions ? 'Sessions' : 'Today', group: 'main', phone: true, exact: true },
    ...(hasProgramming
      ? [{ key: 'workouts', href: '/dashboard/workouts', label: 'Workouts', group: 'main', phone: true } as NavItem]
      : []),
    ...(hasNutrition
      ? [{ key: 'nutrition', href: '/dashboard/nutrition', label: 'Nutrition', group: 'main', phone: true } as NavItem]
      : []),
    { key: 'checkins', href: '/dashboard/check-ins', label: 'Check-ins', group: 'main', phone: true },
    // A client has exactly one conversation, so this is a tab rather than something buried in
    // Activity. The badge is replies from their trainer they haven't opened yet.
    { key: 'messages', href: '/dashboard/messages', label: 'Messages', group: 'main', phone: true, badge: messages },
    { key: 'alerts', href: '/dashboard/alerts', label: 'Activity', group: 'main', phone: true, badge: activity },
  ]
}

/** The phone's bottom bar, in the list's order. */
export function phoneItems(items: NavItem[]): NavItem[] {
  return items.filter((i) => i.phone)
}

export type SidebarGroup = { group: NavGroup; label: string; items: NavItem[] }

/** The desktop sidebar: the groups in order, each with its items; empty groups are dropped. */
export function sidebarGroups(items: NavItem[]): SidebarGroup[] {
  return (Object.keys(GROUP_LABELS) as NavGroup[])
    .map((group) => ({ group, label: GROUP_LABELS[group], items: items.filter((i) => i.group === group) }))
    .filter((g) => g.items.length > 0)
}

export function matches(item: Pick<NavItem, 'href' | 'exact' | 'owns'>, pathname: string): boolean {
  if (pathname === item.href) return true
  if (!item.exact && pathname.startsWith(item.href + '/')) return true
  return (item.owns ?? []).some((p) => pathname === p || pathname.startsWith(p + '/'))
}

/** The lit item: the longest matching href wins, so /dashboard/clients doesn't also light Today. */
export function resolveActive(items: Pick<NavItem, 'href' | 'exact' | 'owns'>[], pathname: string): string | undefined {
  return items
    .filter((i) => matches(i, pathname))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href
}
