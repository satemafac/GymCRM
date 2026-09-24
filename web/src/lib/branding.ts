/**
 * Reading the tenant's branding blob, and deciding what is readable on top of it.
 *
 * `tenants.branding` is jsonb and has always been documented as
 * `{logo_url, primary_color, accent_color, theme}`. Only two keys are used: the logo's
 * storage key and the accent colour.
 */

export type Branding = {
  /** Storage object key in the public `branding` bucket, e.g. `<tenant>/logo`. Never a URL. */
  logoUrl: string | null
  /** 6-digit hex, or null to keep the product's own brand colour. */
  accentColor: string | null
}

export function readBranding(raw: unknown): Branding {
  const b = (raw ?? {}) as Record<string, unknown>
  const logo = typeof b.logo_url === 'string' && b.logo_url ? b.logo_url : null
  const accent =
    typeof b.accent_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(b.accent_color)
      ? b.accent_color
      : null
  return { logoUrl: logo, accentColor: accent }
}

/**
 * Black or white, whichever stays readable ON the given colour.
 *
 * The accent is used as a button fill with text on it. A trainer who picks a pale yellow and
 * gets white text on it has a button nobody can read, and he would reasonably blame the app
 * rather than his colour choice. Deriving the foreground removes the failure instead of
 * documenting it.
 *
 * Relative luminance per WCAG, with the sRGB gamma expansion — the naive (r+g+b)/3 average
 * puts the switch in the wrong place for saturated greens and blues, which is most of the
 * colours a gym brand actually uses.
 */
export function readableOn(hex: string): '#000000' | '#ffffff' {
  const channel = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const r = channel(parseInt(hex.slice(1, 3), 16))
  const g = channel(parseInt(hex.slice(3, 5), 16))
  const b = channel(parseInt(hex.slice(5, 7), 16))
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  // Contrast against white is (1.05)/(L+0.05); against black it is (L+0.05)/0.05. They cross
  // at L ≈ 0.179, so that is the switch rather than a guessed midpoint.
  return luminance > 0.179 ? '#000000' : '#ffffff'
}

/**
 * The CSS that makes a tenant's accent the product's brand colour.
 *
 * Deliberately narrow: two custom properties, not a theme. The canvas, cards, borders and
 * text tokens are tuned together and a tenant cannot reach them — the worst a bad colour can
 * do here is make one accent ugly, never make the app unreadable.
 *
 * Returns '' when there is no accent, so the caller renders no <style> at all rather than an
 * empty one.
 */
export function brandingCss(accent: string | null): string {
  if (!accent) return ''
  return `:root{--color-brand:${accent};--color-brand-foreground:${readableOn(accent)};}`
}
