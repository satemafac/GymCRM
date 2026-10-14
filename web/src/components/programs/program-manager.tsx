'use client'

import Link from 'next/link'
import { useActionState, useState, useTransition } from 'react'
import {
  deleteProgram,
  setProgramPublished,
  setProgramTemplate,
  type ActionState,
} from '@/app/actions/programs'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { MiniSubmit } from '@/components/ui/form'
import { formatMoney, cn } from '@/lib/utils'
import type { ProgramRow } from '@/lib/program-data'

// Selling a one-off programme: author it, then publish it deliberately.
//
// Publishing is the moment a page becomes reachable by anyone on the internet, so it is its own
// explicit toggle rather than a side effect of saving, and the public URL is shown next to it
// so the trainer can see exactly what they are putting into the world.

function PublishToggle({ program }: { program: ProgramRow }) {
  const [, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [live, setLive] = useState(program.isPublished)

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        aria-pressed={live}
        onClick={() =>
          startTransition(async () => {
            setError(null)
            const next = !live
            setLive(next)
            const res = await setProgramPublished(program.id, next)
            if (res.error) {
              setLive(!next) // put it back — the server is the truth about what is public
              setError(res.error)
            }
          })
        }
        className={cn(
          'inline-flex min-h-11 cursor-pointer items-center rounded-lg border px-3 text-xs transition-colors',
          live
            ? 'border-brand bg-brand/15 text-brand'
            : 'border-border text-muted hover:border-border-strong hover:text-fg',
        )}
      >
        {live ? 'Live' : 'Draft'}
      </button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  )
}

// What the buyer receives. Without at least one workout attached, a purchase hands over the
// description and nothing else — so the empty state says exactly that rather than looking like
// a stylistic choice.
function ProgramContents({
  program,
  templates,
}: {
  program: ProgramRow
  templates: { id: string; name: string }[]
}) {
  const [, startTransition] = useTransition()
  const [attached, setAttached] = useState<string[]>(program.templateIds)
  const [error, setError] = useState<string | null>(null)

  if (templates.length === 0) return null

  return (
    <details className="mt-2 w-full">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-xs text-muted transition-colors hover:text-fg">
        {attached.length === 0
          ? 'No workouts attached — buyers get the description only'
          : `${attached.length} workout${attached.length === 1 ? '' : 's'} included`}
      </summary>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {templates.map((t) => {
          const on = attached.includes(t.id)
          return (
            <li key={t.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() =>
                  startTransition(async () => {
                    setError(null)
                    const next = !on
                    setAttached((cur) => (next ? [...cur, t.id] : cur.filter((x) => x !== t.id)))
                    const res = await setProgramTemplate(program.id, t.id, next)
                    if (res.error) {
                      setAttached((cur) => (next ? cur.filter((x) => x !== t.id) : [...cur, t.id]))
                      setError(res.error)
                    }
                  })
                }
                className={cn(
                  'inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3 text-xs transition-colors',
                  on
                    ? 'border-brand bg-brand/15 text-brand'
                    : 'border-border text-subtle hover:border-border-strong hover:text-muted',
                )}
              >
                {t.name}
              </button>
            </li>
          )
        })}
      </ul>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      <p className="mt-2 text-xs text-subtle">
        Assigned to the buyer the moment they pay, undated — they work through them at their own
        pace. Changing this only affects future purchases.
      </p>
    </details>
  )
}

function DeleteProgram({ program }: { program: ProgramRow }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteProgram, undefined)
  useActionRefresh(state)
  const [confirming, setConfirming] = useState(false)

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex min-h-11 cursor-pointer items-center px-2 text-xs text-subtle transition-colors hover:text-danger"
      >
        Delete
      </button>
    )
  }
  return (
    <form action={action} className="flex items-center gap-1">
      <input type="hidden" name="programId" value={program.id} />
      <MiniSubmit className="border border-danger text-danger hover:bg-danger/10">
        Delete
      </MiniSubmit>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="inline-flex min-h-11 cursor-pointer items-center px-2 text-xs text-muted transition-colors hover:text-fg"
      >
        Cancel
      </button>
      {state?.error && <span className="text-xs text-danger">{state.error}</span>}
    </form>
  )
}

export function ProgramManager({
  programs,
  tenantSlug,
  templates,
}: {
  /** The programs sold before calendar programs (kind 'fixed'). New ones are built and sold in
   *  Workouts → Programs (O8), so this manages what exists and no longer creates. */
  programs: ProgramRow[]
  tenantSlug: string
  templates: { id: string; name: string }[]
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-medium text-fg">Earlier programs for sale</h2>
          <p className="mt-1 text-sm text-muted">
            Lists of workouts sold before calendar programs. New programs are built and sold from{' '}
            <Link href="/dashboard/programs" className="text-accent transition-opacity hover:opacity-80">
              Workouts → Programs
            </Link>
            .
          </p>
        </div>
      </header>

      {programs.length === 0 ? (
        <p className="text-sm text-subtle">
          Nothing for sale yet. A program is a one-off purchase — good for the audience you
          haven&rsquo;t met in person.
        </p>
      ) : (
        <ul className="space-y-2">
          {programs.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-fg">{p.title}</p>
                <p className="mt-0.5 text-xs tabular-nums text-muted">
                  {formatMoney(p.priceCents, p.currency)}
                  {' · '}
                  {p.salesCount} sold
                  {p.isPublished && (
                    <>
                      {' · '}
                      <a
                        href={`/p/${tenantSlug}/${p.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline decoration-border underline-offset-4 hover:decoration-brand"
                      >
                        /p/{tenantSlug}/{p.slug}
                      </a>
                    </>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <PublishToggle program={p} />
                {p.salesCount === 0 && <DeleteProgram program={p} />}
              </div>
              <ProgramContents program={p} templates={templates} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
