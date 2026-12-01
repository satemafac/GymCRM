import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { suggestVideosForAll, syncVideoSources } from '@/lib/video-sync'

// Every six hours: read what is new on the channels he picked, then offer clips for the
// exercises that have no video (O17, 20261128000001). Nothing is attached here; the trainer
// accepts each one on Library › Suggested videos.
//
// The first full read of six channels spans a few runs (each stops at its call budget and
// resumes); after that a run costs a few quota units. Without YOUTUBE_API_KEY the read is skipped
// and suggestions come only from what was read before.
export const maxDuration = 300

export async function GET(request: NextRequest) {
  // Fails CLOSED, like every cron here: an unset CRON_SECRET must lock the door, not remove it.
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const key = process.env.YOUTUBE_API_KEY
  try {
    const sync = key ? await syncVideoSources({ admin, key }) : { skipped: 'YOUTUBE_API_KEY is not set' }
    const suggest = await suggestVideosForAll(admin)
    return NextResponse.json({ sync, suggest }, { status: suggest.failed.length > 0 ? 207 : 200 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 500 })
  }
}
