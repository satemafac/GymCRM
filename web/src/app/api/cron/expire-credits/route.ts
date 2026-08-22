import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

// Nightly credit expiry sweep. Same shape as expire-invitations: Vercel Cron adds
// `Authorization: Bearer $CRON_SECRET`, and we verify it before doing anything.
//
// This endpoint destroys money. expire_credits() is revoked from anon and authenticated
// precisely so the service role is the only thing that can reach it, and the secret check
// below is what stands between "the cron ran" and "anyone can zero a roster".
export async function GET(request: NextRequest) {
  // Fails CLOSED — an unset CRON_SECRET must not leave a service-role endpoint open.
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('expire_credits')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ expired: data ?? 0 })
}
