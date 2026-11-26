// How a package's sessions read, everywhere a package is shown or sent (O30): the trainer's list,
// the shop, a package offer's notice and email, a subscription card. One place, because an
// online package has no sessions — "online clients do not receive in-person sessions" (his email,
// 2026-11-26) — and "0 sessions · $199" in one corner of the app would undo the rest. Pure.

/** A package with no sessions is online coaching: blank in the form, 0 in the database. */
export function hasNoSessions(count: number | null | undefined): boolean {
  return !count || count <= 0
}

/** "10 sessions", "8 sessions a month", or "Online coaching" when there are none. */
export function sessionsText(count: number | null | undefined, kind?: string, interval?: string | null): string {
  if (hasNoSessions(count)) return 'Online coaching'
  const n = count as number
  return `${n} session${n === 1 ? '' : 's'}${kind === 'subscription' ? ` a ${interval ?? 'month'}` : ''}`
}

/** "10 sessions · $400.00", "8 sessions a month · $320.00 a month", "Online coaching · $199.00 a month". */
export function packageDetail(pkg: {
  kind: string
  session_count: number
  price_cents: number
  currency: string
  interval: string | null
}): string {
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: (pkg.currency || 'usd').toUpperCase() }).format(
    pkg.price_cents / 100,
  )
  const per = pkg.kind === 'subscription' ? ` a ${pkg.interval ?? 'month'}` : ''
  return `${sessionsText(pkg.session_count, pkg.kind, pkg.interval)} · ${money}${per}`
}
