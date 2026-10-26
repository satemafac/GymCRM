// Barcodes on food packaging (O7, step 3) — which numbers are real, and what to look them up as.
// Pure, and used on both sides: the scanner checks a read before it asks the server, and the
// lookup route checks again before anything reaches Open Food Facts or the catalogue.
//
// Four symbologies are on groceries: EAN-13 (most of the world), UPC-A (North America, the same
// thing with the leading 0 left off), EAN-8 and UPC-E (small packs). Every one ends in a check
// digit, so a misread or a mistyped digit is caught here rather than looked up.

export type BarcodeFormat = 'ean_13' | 'ean_8' | 'upc_a' | 'upc_e'

/** The GS1 check digit for the digits before it: weights 3,1,3,… from the right. */
export function checkDigit(body: string): number {
  let sum = 0
  for (let i = 0; i < body.length; i++) {
    const d = body.charCodeAt(body.length - 1 - i) - 48
    sum += i % 2 === 0 ? d * 3 : d
  }
  return (10 - (sum % 10)) % 10
}

/** Whether the last digit is the right check digit for the rest. */
export function hasValidCheckDigit(code: string): boolean {
  return /^\d{2,}$/.test(code) && checkDigit(code.slice(0, -1)) === Number(code[code.length - 1])
}

/**
 * A UPC-E code (8 digits: number system 0 or 1, six digits, check digit) written out as the
 * UPC-A it stands for, or null if it is not one. The check digit belongs to the UPC-A.
 */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null
  const ns = code[0]
  const d = code.slice(1, 7)
  const check = code[7]
  const last = Number(d[5])
  let body: string
  if (last <= 2) body = d.slice(0, 2) + d[5] + '0000' + d.slice(2, 5)
  else if (last === 3) body = d.slice(0, 3) + '00000' + d.slice(3, 5)
  else if (last === 4) body = d.slice(0, 4) + '00000' + d[4]
  else body = d.slice(0, 5) + '0000' + d[5]
  const upcA = ns + body + check
  return hasValidCheckDigit(upcA) ? upcA : null
}

/**
 * What to look a barcode up as, best first — or an empty list when it cannot be a product code.
 *
 * Spaces and dashes are let go (a typed code is often grouped like the print under the bars).
 * Twelve-digit UPC-A becomes the thirteen-digit EAN it equals, and UPC-E is written out in full,
 * so one product is cached under one id however it was scanned. Eight digits are ambiguous when
 * typed — an EAN-8 and a UPC-E look alike — so both readings that pass their check digit are
 * offered, the format the scanner reported (if any) first.
 */
export function barcodeCandidates(input: string, format?: string | null): string[] {
  const digits = input.replace(/[\s-]/g, '')
  if (!/^\d+$/.test(digits)) return []
  switch (digits.length) {
    case 13:
      return hasValidCheckDigit(digits) ? [digits] : []
    case 12:
      return hasValidCheckDigit(digits) ? ['0' + digits] : []
    case 8: {
      const ean8 = hasValidCheckDigit(digits) ? digits : null
      const upcA = expandUpcE(digits)
      const upcE = upcA ? '0' + upcA : null
      const order = format === 'upc_e' ? [upcE, ean8] : [ean8, upcE]
      return order.filter((c): c is string => c !== null)
    }
    default:
      return []
  }
}

/** The id a looked-up product is cached under in `foods`. */
export const offFoodId = (code: string) => `off:${code}`
