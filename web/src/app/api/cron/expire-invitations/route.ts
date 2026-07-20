import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

// Vercel Cron hits this hourly. Vercel adds `Authorization: Bearer $CRON_SECRET`
// when CRON_SECRET is set in the project env; we verify it before running.
export async function GET(request: NextRequest) {
  // Fails CLOSED — an unset CRON_SECRET must not leave a service-role endpoint open.
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('expire_invitations')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ expired: data ?? 0 })
}
