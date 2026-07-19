'use client'

import { useActionState } from 'react'
import { MiniSubmit } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import type { ActionState } from '@/app/actions/scheduling'

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>

// Generic id-based row action (remove / archive / activate) for management lists.
export function RowAction({
  action,
  id,
  label,
  tone = 'default',
  extra,
  confirm,
}: {
  action: Action
  id: string
  label: string
  tone?: 'default' | 'danger'
  extra?: Record<string, string>
  /** Shown before submitting. Use where the row takes related data down with it. */
  confirm?: string
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(action, undefined)
  useActionRefresh(state)
  const cls =
    tone === 'danger'
      ? 'border border-border text-danger hover:border-danger'
      : 'border border-border text-muted hover:border-border-strong hover:text-fg'
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault()
      }}
      className="inline-flex flex-col items-end"
    >
      <input type="hidden" name="id" value={id} />
      {extra &&
        Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <MiniSubmit className={cls}>{label}</MiniSubmit>
      {state?.error && <span className="mt-1 text-xs text-danger">{state.error}</span>}
    </form>
  )
}
