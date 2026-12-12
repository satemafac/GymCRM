'use server'

import { revalidatePath } from 'next/cache'
import { getSessionContext } from '@/lib/auth-context'
import { createAdminClient } from '@/lib/supabase/admin'
import { channelUrl, mapChannel, parseChannelHandle } from '@/lib/youtube'
import { readOwnChannel } from '@/lib/video-sync'
import type { ActionState } from '@/app/actions/scheduling'

/**
 * A studio's own YouTube channel (O17 step 2, 20261211000001): its clips are suggested first. Staff
 * set it; the row is written with the service role, as every video_sources row is (RLS lets staff
 * read their studio's, never write it), and only after this checks they are staff of the studio it
 * is for — the studio is the caller's own, never taken from the form.
 *
 * The channel is looked up on YouTube before it is saved (one quota unit), so a mistyped handle is
 * refused here rather than failing quietly in the cron, then read and matched at once.
 */
export async function setOwnChannel(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can set the studio’s channel.' }
  const tenantId = ctx.active.tenant_id

  const handle = parseChannelHandle(formData.get('channel'))
  if (!handle) return { error: 'Paste your channel’s link (the one with @ in it), or its @handle.' }
  const key = process.env.YOUTUBE_API_KEY
  if (!key) return { error: 'Suggested videos aren’t switched on yet.' }

  let channel: ReturnType<typeof mapChannel>
  try {
    const res = await fetch(channelUrl(handle, key), { signal: AbortSignal.timeout(10_000) })
    channel = res.ok ? mapChannel(await res.json()) : null
    if (!res.ok) return { error: 'YouTube didn’t answer. Try again in a minute.' }
  } catch {
    return { error: 'YouTube didn’t answer. Try again in a minute.' }
  }
  if (!channel) return { error: `No YouTube channel is called ${handle}. Check the link.` }

  const admin = createAdminClient()
  const { data: current } = await admin.from('video_sources').select('id, channel_id').eq('tenant_id', tenantId).maybeSingle()
  if (current?.channel_id !== channel.channelId) {
    // A channel is a source once (video_sources_one_channel): one of the shared six is suggested
    // already, and another studio's stays theirs.
    const { data: taken } = await admin.from('video_sources').select('tenant_id').eq('channel_id', channel.channelId).maybeSingle()
    if (taken) {
      return {
        error: taken.tenant_id
          ? 'That channel is already another studio’s.'
          : 'That channel is already one of the suggested channels, so its clips are offered already.',
      }
    }
    // A different channel replaces the old one, and its clips (and their suggestions) go with it.
    if (current) await admin.from('video_sources').delete().eq('id', current.id)
    const { error } = await admin.from('video_sources').insert({
      tenant_id: tenantId,
      handle,
      label: channel.title ?? ctx.active.tenants?.name ?? 'Your channel',
      prefers: [],
      channel_id: channel.channelId,
      uploads_playlist: channel.uploads,
    })
    if (error) return { error: 'Could not save the channel. Try again.' }
  }

  const read = await readOwnChannel(admin, key, tenantId)
  revalidatePath('/dashboard/library/videos')
  revalidatePath('/dashboard/library')
  if (read.error) return { ok: `Saved ${handle}. YouTube didn’t give us its clips yet; they’re read every six hours.` }
  return {
    ok:
      read.read === 0
        ? `Saved ${handle}. No public clips there yet: new uploads are picked up every six hours.`
        : `Saved ${handle}: read ${read.read} ${read.read === 1 ? 'clip' : 'clips'}, ${read.suggested} new ${read.suggested === 1 ? 'suggestion' : 'suggestions'}.`,
  }
}

/** Take the studio's channel off: its clips stop being suggested, and those waiting go. */
export async function removeOwnChannel(): Promise<ActionState> {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.isCoach) return { error: 'Only trainers can change the studio’s channel.' }
  const admin = createAdminClient()
  const { error } = await admin.from('video_sources').delete().eq('tenant_id', ctx.active.tenant_id)
  if (error) return { error: 'Could not remove the channel. Try again.' }
  revalidatePath('/dashboard/library/videos')
  revalidatePath('/dashboard/library')
  return { ok: 'Removed.' }
}
