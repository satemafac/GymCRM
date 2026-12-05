// Which clients see a package in the shop (his email of 2026-12-02): "online clients only see online
// packages, while in-person and hybrid clients only see packages corresponding to their client
// type." Read by the shop and by the checkout's gate (purchasablePackage), so a package a client
// cannot see is one they cannot buy. Pure. An offer to one client (O22) is outside this rule: a
// package the trainer sent is theirs to buy whatever it says.
import type { ClientTypeValue } from '@/lib/client-type'
import { hasNoSessions } from '@/lib/package-text'

/** `packages.shown_to`: null follows the package's sessions; a list names the client types. */
export type ShownTo = ClientTypeValue[] | null

/** The client types that see it: as set, or by its sessions (none → online; some → in-person and hybrid). */
export function audienceOf(pkg: { session_count: number | null; shown_to?: ShownTo }): ClientTypeValue[] {
  if (pkg.shown_to && pkg.shown_to.length > 0) return pkg.shown_to
  return hasNoSessions(pkg.session_count) ? ['virtual'] : ['in_person', 'hybrid']
}

/**
 * Whether a client of this type sees the package in the shop. A client with no type yet sees every
 * package, as they always have: every client predating client types has none.
 */
export function shownToClient(pkg: { session_count: number | null; shown_to?: ShownTo }, clientType: ClientTypeValue | null | undefined): boolean {
  if (!clientType) return true
  return audienceOf(pkg).includes(clientType)
}

/** The choices in the package form, each a value the action reads back into `shown_to`. */
export const SHOWN_TO_OPTIONS: { value: string; label: string; types: ShownTo }[] = [
  { value: 'auto', label: 'Matches its sessions', types: null },
  { value: 'in_person,hybrid', label: 'In-person and hybrid clients', types: ['in_person', 'hybrid'] },
  { value: 'in_person', label: 'In-person clients only', types: ['in_person'] },
  { value: 'hybrid', label: 'Hybrid clients only', types: ['hybrid'] },
  { value: 'virtual', label: 'Online clients only', types: ['virtual'] },
  { value: 'in_person,virtual,hybrid', label: 'Every client', types: ['in_person', 'virtual', 'hybrid'] },
]

/** The form's value for a package's `shown_to` ('auto' for null, or one not in the list). */
export function shownToValue(shownTo: ShownTo): string {
  if (!shownTo || shownTo.length === 0) return 'auto'
  const key = [...shownTo].sort().join(',')
  return SHOWN_TO_OPTIONS.find((o) => o.types && [...o.types].sort().join(',') === key)?.value ?? 'auto'
}

/** The form's value back to `shown_to`; anything unknown is null (by its sessions). */
export function parseShownTo(value: unknown): ShownTo {
  const option = SHOWN_TO_OPTIONS.find((o) => o.value === value)
  return option?.types ? [...option.types] : null
}

/** "Online clients", "In-person and hybrid clients", "Every client" — for the trainer's list. */
export function audienceText(pkg: { session_count: number | null; shown_to?: ShownTo }): string {
  const types = audienceOf(pkg)
  if (types.length === 3) return 'Every client'
  const names = (['in_person', 'hybrid', 'virtual'] as const)
    .filter((t) => types.includes(t))
    .map((t) => ({ in_person: 'in-person', hybrid: 'hybrid', virtual: 'online' })[t])
  const text = names.length === 2 ? `${names[0]} and ${names[1]}` : names[0]
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} clients`
}
