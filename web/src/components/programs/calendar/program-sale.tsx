'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { ArrowTopRightOnSquareIcon, CheckIcon, LinkIcon } from '@heroicons/react/24/outline'
import { updateProgramSale, type ActionState } from '@/app/actions/program-calendar'
import { Input, Label, MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { formatMoney, slugify } from '@/lib/utils'
import type { ProgramSale } from '@/lib/program-calendar-data'

const textareaClass =
  'w-full min-h-24 rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand'

/**
 * Sell a calendar program from a link (O8) — his "challenges": a low-cost six-week program
 * posted to Instagram. "Put on sale" saves what is on screen and goes live in one step, "Save"
 * keeps the details without selling, and coming off sale never takes the program from anyone
 * who bought it.
 *
 * The fields hold their own state. React resets a form once its action has run, refused or
 * not, so with plain defaultValues a duplicate link or an eleventh "what you get" line wiped the
 * price, description and checklist he had just typed — and only the server can refuse those.
 */
export function ProgramSaleSection({
  programId,
  title,
  sale,
  hasWorkouts,
  origin,
  tenantSlug,
}: {
  programId: string
  title: string
  sale: ProgramSale
  hasWorkouts: boolean
  origin: string
  tenantSlug: string
}) {
  const [state, act] = useActionState<ActionState, FormData>(updateProgramSale, undefined)
  useActionRefresh(state)
  const [price, setPrice] = useState(sale.priceCents ? (sale.priceCents / 100).toString() : '')
  const [slug, setSlug] = useState(sale.slug ?? slugify(title))
  const [description, setDescription] = useState(sale.description ?? '')
  const [benefits, setBenefits] = useState(sale.benefits.join('\n'))
  const onSale = sale.isPublished && !!sale.slug
  const link = sale.slug ? `${origin}/p/${tenantSlug}/${sale.slug}` : null
  // A new link for a program already on sale breaks every place the old one was posted.
  const movingLink = onSale && slug !== sale.slug

  return (
    <div className="space-y-4">
      {onSale && link ? (
        <div className="space-y-3 rounded-xl border border-brand/40 bg-card p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-brand">
            <CheckIcon className="h-4 w-4" aria-hidden />
            {`On sale for ${formatMoney(sale.priceCents ?? 0)}`}
          </p>
          <p className="break-all text-sm text-fg">{link}</p>
          <div className="flex flex-wrap items-center gap-2">
            <CopyLink link={link} />
            <Link
              href={`/p/${tenantSlug}/${sale.slug}`}
              target="_blank"
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              <ArrowTopRightOnSquareIcon className="h-4 w-4" aria-hidden />
              Open the page
            </Link>
          </div>
          {!hasWorkouts && (
            <p className="text-sm text-danger">
              Nothing is scheduled on it, so a buyer would pay and get nothing. Add workouts, or take
              it off sale.
            </p>
          )}
          <p className="text-xs text-subtle">
            {`${sale.salesCount} sold. Sales and fixing a mistyped email are on Business → Sales.`}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">
          A link you can post anywhere — Instagram, a story, a text. Buyers pay with Stripe, get an
          account and a sign-in link by email, and start on day 1 the day they pay.
        </p>
      )}

      <form action={act} className="space-y-3 rounded-xl border border-border bg-card p-4">
        <input type="hidden" name="id" value={programId} />
        <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
          <div>
            <Label htmlFor="sale-price">Price ($)</Label>
            <Input
              id="sale-price"
              name="priceDollars"
              type="number"
              inputMode="decimal"
              min={1}
              max={10000}
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="29"
              required
            />
          </div>
          <div>
            <Label htmlFor="sale-slug">Link</Label>
            <Input
              id="sale-slug"
              name="slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              pattern="[a-z0-9][a-z0-9\-]{1,60}"
              title="Lowercase letters, numbers and hyphens"
              required
            />
            <p className="mt-1 break-all text-xs text-subtle">{`${origin}/p/${tenantSlug}/${slug || 'your-link'}`}</p>
            {movingLink && (
              <p className="mt-1 text-xs text-warning">
                Saving moves the page. Anywhere you posted the old link stops working.
              </p>
            )}
          </div>
        </div>
        <div>
          <Label htmlFor="sale-description">Description (optional)</Label>
          <textarea
            id="sale-description"
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={5000}
            placeholder="Who it's for, what each week looks like, what they'll need."
            className={textareaClass}
          />
        </div>
        <div>
          <Label htmlFor="sale-benefits">What you get — one per line (optional)</Label>
          <textarea
            id="sale-benefits"
            name="benefits"
            value={benefits}
            onChange={(e) => setBenefits(e.target.value)}
            placeholder={'3 workouts a week, in the app\nDemo videos for every exercise\nForm checks from me'}
            className={textareaClass}
          />
          <p className="mt-1 text-xs text-subtle">Shown as a checklist on the program&rsquo;s page. Up to ten lines.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {onSale ? (
            <>
              <MiniSubmit name="intent" value="save" className="border border-border text-fg hover:border-border-strong">
                Save changes
              </MiniSubmit>
              {/* formNoValidate: taking it off sale ignores the fields, so a half-edited price
                  must not stand in the way. */}
              <MiniSubmit
                name="intent"
                value="unpublish"
                formNoValidate
                className="border border-border font-normal text-muted hover:border-danger hover:text-danger"
              >
                Take off sale
              </MiniSubmit>
            </>
          ) : (
            <>
              <MiniSubmit
                name="intent"
                value="publish"
                disabled={!hasWorkouts}
                className="bg-brand px-4 text-brand-foreground hover:opacity-90"
              >
                Put on sale
              </MiniSubmit>
              <MiniSubmit name="intent" value="save" className="border border-border text-fg hover:border-border-strong">
                Save
              </MiniSubmit>
            </>
          )}
        </div>
        {!onSale && !hasWorkouts && (
          <p className="text-xs text-subtle">Put some workouts on the schedule above before you sell it.</p>
        )}
        {state?.ok && (
          <p role="status" className="text-sm text-muted">
            {state.ok}
          </p>
        )}
        {state?.error && (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        )}
      </form>
    </div>
  )
}

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(link)
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        } catch {
          // Clipboard refused (an insecure context, a denied permission): the link is on screen.
        }
      }}
      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3 text-sm font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98]"
    >
      <LinkIcon className="h-4 w-4" aria-hidden />
      <span aria-live="polite">{copied ? 'Copied' : 'Copy link'}</span>
    </button>
  )
}
