export type ClientTypeValue = 'in_person' | 'virtual' | 'hybrid'

// The enum says 'virtual'; the trainer says "online". Label with his word and leave the
// column alone — renaming a Postgres enum value to win a vocabulary argument is not worth it.
export const CLIENT_TYPE_LABELS: Record<ClientTypeValue, string> = {
  in_person: 'In person',
  virtual: 'Online',
  hybrid: 'Hybrid',
}

export const CLIENT_TYPE_OPTIONS: { value: ClientTypeValue; label: string }[] = [
  { value: 'in_person', label: CLIENT_TYPE_LABELS.in_person },
  { value: 'virtual', label: CLIENT_TYPE_LABELS.virtual },
  { value: 'hybrid', label: CLIENT_TYPE_LABELS.hybrid },
]

/**
 * Whether this client sees workouts and programming.
 *
 * Everyone does unless they are EXPLICITLY in-person. Null means access on purpose: every
 * client predating this change has a null type, and storefront buyers are provisioned with
 * none at all, so failing closed would strip access from people who already had it. Mirrors
 * `public.has_programming_access` — the database is the real gate; this is what the UI reads.
 */
export function hasProgrammingAccess(clientType: ClientTypeValue | null | undefined): boolean {
  return clientType !== 'in_person'
}

/**
 * Whether this client tracks nutrition (O7). The same as programming for now — every client but
 * one marked in-person — until Terrence answers who it is for. Mirrors
 * `public.has_nutrition_access`, which is the real gate.
 */
export function hasNutritionAccess(clientType: ClientTypeValue | null | undefined): boolean {
  return hasProgrammingAccess(clientType)
}

/**
 * Whether this client trains in sessions with the trainer, and so has a balance of them (O29).
 *
 * Everyone does but an ONLINE client ('virtual'): "online clients do not receive in-person
 * sessions" (Terrence, 2026-11-26). Null keeps sessions, for the same reason null keeps
 * programming — every client predating client types has none. Only what is SHOWN changes: the
 * credits themselves, the ledger and every guard on them are untouched, so marking a client
 * online and back again loses nothing.
 */
export function hasSessions(clientType: ClientTypeValue | null | undefined): boolean {
  return clientType !== 'virtual'
}
