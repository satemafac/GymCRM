'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'
import { notifyProgressReport } from '@/lib/notifications'
import { periodLabel } from '@/lib/progress-report'

export type ActionState = { error?: string; ok?: string; reportId?: string } | undefined

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick the period again')
const sendSchema = z
  .object({
    clientId: z.string().uuid('Missing client'),
    from: day,
    to: day,
    note: z.string().trim().max(2000, 'Keep the note under 2,000 characters').optional(),
  })
  .refine((v) => v.from <= v.to, { message: 'The period ends before it starts' })

/**
 * Send a client their progress report (O31, 20261126000001): a row they can open any time, worked
 * out live from their history for the period, plus a notice and an email saying it's there. The
 * insert policy is the guard — staff only, and only about a client on their own roster.
 */
export async function sendProgressReport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can send progress reports.' }

  const parsed = sendSchema.safeParse({
    clientId: formData.get('clientId'),
    from: formData.get('from'),
    to: formData.get('to'),
    note: formData.get('note') || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { clientId, from, to, note } = parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('progress_reports')
    .insert({ tenant_id: ctx.active.tenant_id, client_id: clientId, period_from: from, period_to: to, note: note || null })
    .select('id')
    .single()
  if (error || !data) return { error: error?.message ?? 'Could not save the report.' }

  const notice = await notifyProgressReport({
    tenantId: ctx.active.tenant_id,
    clientId,
    reportId: data.id as string,
    periodText: periodLabel(from, to),
  })
  revalidatePath(`/dashboard/clients/${clientId}`)
  revalidatePath('/dashboard')
  if (notice.error) return { error: `Saved, but the notice didn't go out: ${notice.error}`, reportId: data.id as string }
  return { ok: 'Sent.', reportId: data.id as string }
}
