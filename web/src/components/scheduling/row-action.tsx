'use client'

import { useActionState } from 'react'
import { MiniSubmit } from '@/components/ui/form'
import { ConfirmDialog, type ConfirmSpec } from '@/components/ui/confirm-dialog'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { useConfirmSubmit } from '@/lib/use-confirm-submit'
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
  /** Ask first. Use where the row takes related data down with it. */
  confirm?: ConfirmSpec
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(action, undefined)
  useActionRefresh(state)
  const [formRef, gate] = useConfirmSubmit(!!confirm)

  const cls =
    tone === 'danger'
      ? 'border border-border text-danger hover:border-danger'
      : 'border border-border text-muted hover:border-border-strong hover:text-fg'

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={gate.onSubmit}
      className="inline-flex flex-col items-end"
    >
      <input type="hidden" name="id" value={id} />
      {extra &&
        Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <MiniSubmit className={cls}>{label}</MiniSubmit>
      {state?.error && <span className="mt-1 text-xs text-danger">{state.error}</span>}
      {confirm && (
        <ConfirmDialog
          open={gate.open}
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel ?? label}
          onConfirm={gate.confirm}
          onCancel={gate.cancel}
        />
      )}
    </form>
  )
}
