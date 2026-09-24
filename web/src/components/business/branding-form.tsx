'use client'

import { useActionState, useState } from 'react'
import { updateBranding, removeLogo, type ActionState } from '@/app/actions/tenant'
import { Label, FieldError, SubmitButton } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { readableOn } from '@/lib/branding'

/**
 * The trainer's logo and accent colour.
 *
 * Go-live 1.7 has asked him for these since August and the app had nowhere to put them, so
 * that row was blocked on us rather than on him.
 *
 * The preview is the point. A hex field with no preview asks a trainer to imagine a colour
 * on a screen he cannot see, and the one thing he actually wants to know — "is my text
 * readable on that?" — is answered here before he saves rather than after.
 */
export function BrandingForm({
  logoSrc,
  accentColor,
  businessName,
}: {
  /** Public URL of the current logo, or null. */
  logoSrc: string | null
  accentColor: string | null
  businessName: string
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateBranding, undefined)
  const [accent, setAccent] = useState(accentColor ?? '')
  const [preview, setPreview] = useState<string | null>(null)
  useActionRefresh(state)

  const valid = /^#[0-9A-Fa-f]{6}$/.test(accent)
  const shown = preview ?? logoSrc

  return (
    <form action={action} className="space-y-5">
      <div>
        <Label htmlFor="logo">Logo</Label>
        <div className="mt-1 flex flex-wrap items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-elevated">
            {shown ? (
              // Not next/image: the source is either a blob: URL from the file picker or a
              // Supabase public URL, and the optimiser adds a round trip and a config entry
              // for a 64px mark that is already tiny.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shown} alt="" className="h-full w-full object-contain" />
            ) : (
              <span className="text-xs text-subtle">None</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <input
              id="logo"
              name="logo"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => {
                const f = e.target.files?.[0]
                setPreview(f ? URL.createObjectURL(f) : null)
              }}
              className="block w-full text-sm text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-elevated file:px-3 file:py-1.5 file:text-sm file:text-fg hover:file:border-border-strong"
            />
            <p className="mt-1 text-xs text-subtle">
              PNG, JPG, WebP or SVG, under 512 KB. Shown to your clients at the top of the app.
            </p>
          </div>
        </div>
        {logoSrc && (
          <button
            type="button"
            onClick={() => removeLogo()}
            className="mt-2 min-h-11 cursor-pointer px-1 text-xs text-muted transition-colors hover:text-danger"
          >
            Remove logo
          </button>
        )}
      </div>

      <div>
        <Label htmlFor="accentColor">Accent colour</Label>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <input
            type="color"
            aria-label="Pick an accent colour"
            value={valid ? accent : '#4FB584'}
            onChange={(e) => setAccent(e.target.value)}
            className="h-10 w-12 cursor-pointer rounded-lg border border-border bg-elevated p-1"
          />
          <input
            id="accentColor"
            name="accentColor"
            value={accent}
            onChange={(e) => setAccent(e.target.value)}
            placeholder="#4FB584"
            spellCheck={false}
            className="w-32 rounded-lg border border-border bg-elevated px-3 py-2 font-mono text-sm text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
          />
          {/* Live, and showing the derived text colour — the answer to the only question a
              trainer has about a hex code. */}
          <span
            className="inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-medium"
            style={
              valid
                ? { backgroundColor: accent, color: readableOn(accent) }
                : { backgroundColor: 'var(--color-brand)', color: 'var(--color-brand-foreground)' }
            }
          >
            {businessName || 'Your button'}
          </span>
        </div>
        <p className="mt-1 text-xs text-subtle">
          Used for buttons and highlights. Leave it blank to keep the app&rsquo;s own green.
          Text on it is chosen automatically so it stays readable.
        </p>
      </div>

      <SubmitButton>Save branding</SubmitButton>
      <FieldError message={state?.error} />
      {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}
    </form>
  )
}
