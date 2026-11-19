// Imperial <-> metric. Canonical storage is metric (height_cm, weight_kg); the UI is imperial
// because the client and their clients are in the US. One place for the conversions so the
// rounding is consistent everywhere and a weight can't drift across an edit/reload cycle.

export const LB_PER_KG = 2.2046226218
const CM_PER_IN = 2.54
const IN_PER_FT = 12

export function lbToKg(lb: number): number {
  // Two decimals matches the weight_kg column (numeric(5,2)); more would be stored lossy.
  return Math.round((lb / LB_PER_KG) * 100) / 100
}

export function kgToLb(kg: number): number {
  return Math.round(kg * LB_PER_KG)
}

export function ftInToCm(feet: number, inches: number): number {
  return Math.round((feet * IN_PER_FT + inches) * CM_PER_IN * 100) / 100
}

// cm -> whole feet + inches. Inches round to nearest and carry into feet at 12, so 71.6cm
// worth of rounding never shows "5 ft 12 in".
export function cmToFtIn(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / CM_PER_IN)
  return { feet: Math.floor(totalInches / IN_PER_FT), inches: totalInches % IN_PER_FT }
}

// Whole years from a date of birth, in local time. Returns null for an absent or
// not-yet-reached date so callers can render "—" rather than a nonsense age.
export function ageFromBirthDate(birthDate: string | null): number | null {
  if (!birthDate) return null
  const [y, m, d] = birthDate.split('-').map(Number)
  if (!y || !m || !d) return null
  const dob = new Date(y, m - 1, d)
  const now = new Date()
  let age = now.getFullYear() - dob.getFullYear()
  const beforeBirthday =
    now.getMonth() < dob.getMonth() ||
    (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate())
  if (beforeBirthday) age--
  return age >= 0 && age < 130 ? age : null
}
