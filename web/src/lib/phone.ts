// US-national display mask for the phone field: (301) 555-0142.
//
// Presentation only, and deliberately dependency-free so it can live in the client bundle
// without dragging phone-number metadata along — the authoritative parse, validation and
// E.164 canonicalisation happen server-side with libphonenumber-js (see validators.ts).
//
// The app's clients are US-based (Frederick / NoVA), so a US mask is the right default. A
// genuinely international number (more than ten digits, or already carrying a country code
// that isn't US) is passed through as +digits rather than mangled into a US shape.
export function formatPhoneDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  let d = digits
  // Drop a leading US country code so a pasted +1 number formats like a local one.
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1)
  if (d.length > 10) return '+' + digits

  const area = d.slice(0, 3)
  const mid = d.slice(3, 6)
  const last = d.slice(6, 10)
  if (d.length > 6) return `(${area}) ${mid}-${last}`
  if (d.length > 3) return `(${area}) ${mid}`
  if (d.length > 0) return `(${area}`
  return ''
}
