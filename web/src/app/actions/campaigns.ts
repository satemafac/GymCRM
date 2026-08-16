'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSessionContext } from '@/lib/auth-context'
import { campaignSchema } from '@/lib/validators'
import { massEmailHtml, sendBulkEmail, unsubscribeUrl, type BulkMessage } from '@/lib/email'

// Sending a mass email. Staff-only, and every decision about WHO receives it is made here
// server-side from the ledger — never from the form, which carries only a tag id and the words.
//
// This file may export only async functions (see verify:actions).

export type ActionState = { error?: string; ok?: string } | undefined

export async function sendCampaign(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can send emails.' }

  const parsed = campaignSchema.safeParse({
    tagId: String(formData.get('tagId') ?? '') || undefined,
    subject: String(formData.get('subject') ?? ''),
    body: String(formData.get('body') ?? ''),
  })
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the message.' }
  const { tagId, subject, body } = parsed.data

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id

  // Resolve the segment through RLS, so a forged tag id from another tenant simply matches
  // nobody rather than reaching across the boundary.
  let segmentName = 'All clients'
  if (tagId) {
    const { data: tag } = await supabase
      .from('tags')
      .select('name')
      .eq('id', tagId)
      .eq('tenant_id', tenantId)
      .maybeSingle()
    if (!tag) return { error: 'That tag no longer exists.' }
    segmentName = tag.name as string
  }

  const { data: members } = await supabase
    .from('tenant_members')
    .select('user_id, profiles!inner(id, full_name, email)')
    .eq('tenant_id', tenantId)
    .eq('role', 'client')
    .eq('status', 'active')

  type Lite = { id: string; full_name: string | null; email: string | null }
  let clients = (members ?? [])
    .map((m) => (m as unknown as { profiles: Lite }).profiles)
    .filter(Boolean)

  if (tagId) {
    const { data: tagged } = await supabase
      .from('client_tags')
      .select('client_id')
      .eq('tenant_id', tenantId)
      .eq('tag_id', tagId)
    const inSegment = new Set((tagged ?? []).map((r) => r.client_id as string))
    clients = clients.filter((c) => inSegment.has(c.id))
  }

  if (clients.length === 0) return { error: 'Nobody is in that group yet.' }

  // From here on the service role, because `email_recipients` has no write policy for anyone —
  // that is what makes an opt-out impossible for a trainer to undo.
  const admin = createAdminClient()
  const { data: tenant } = await admin
    .from('tenants')
    .select('name')
    .eq('id', tenantId)
    .maybeSingle()
  const tenantName = (tenant?.name as string) ?? 'your trainer'

  // Give everyone in the segment a recipient row (and therefore a token) if they lack one.
  // Ignoring conflicts leaves an existing row — and any opt-out on it — untouched.
  await admin
    .from('email_recipients')
    .upsert(
      clients.map((c) => ({ tenant_id: tenantId, profile_id: c.id })),
      { onConflict: 'tenant_id,profile_id', ignoreDuplicates: true },
    )

  const { data: recipients } = await admin
    .from('email_recipients')
    .select('profile_id, token, opted_out_at')
    .eq('tenant_id', tenantId)
    .in(
      'profile_id',
      clients.map((c) => c.id),
    )

  const stateOf = new Map(
    (recipients ?? []).map((r) => [
      r.profile_id as string,
      { token: r.token as string, optedOut: r.opted_out_at !== null },
    ]),
  )

  const messages: BulkMessage[] = []
  let skipped = 0
  for (const c of clients) {
    const state = stateOf.get(c.id)
    // No inbox (a dependent), no token, or they asked not to hear from us. Each is a skip, not
    // a failure — and an opt-out is honoured here rather than anywhere it could be forgotten.
    if (!c.email || !state || state.optedOut) {
      skipped++
      continue
    }
    messages.push({
      to: c.email,
      subject,
      html: massEmailHtml({ body, tenantName, unsubscribeUrl: unsubscribeUrl(state.token) }),
    })
  }

  if (messages.length === 0) {
    return { error: `Nobody in "${segmentName}" can be emailed — they have all opted out.` }
  }

  const result = await sendBulkEmail(messages)

  // Record what happened, not what was attempted.
  await admin.from('email_campaigns').insert({
    tenant_id: tenantId,
    tag_id: tagId ?? null,
    segment_name: segmentName,
    subject,
    body,
    sent_count: result.sent,
    failed_count: result.failed,
    skipped_count: skipped,
    sent_by: ctx.profileId,
  })

  revalidatePath('/dashboard/clients')

  if (result.sent === 0) {
    return { error: `Nothing sent — ${result.reason ?? 'the mailer refused every message'}.` }
  }
  const parts = [`Sent to ${result.sent} client${result.sent === 1 ? '' : 's'}`]
  if (result.failed > 0) parts.push(`${result.failed} failed`)
  if (skipped > 0) parts.push(`${skipped} skipped`)
  return { ok: `${parts.join(' · ')}.` }
}
