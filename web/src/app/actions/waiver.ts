'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/auth-context'

// Record that this client agreed to the waiver as it stands right now.
//
// Everything that matters is decided server-side inside accept_waiver(): the version comes
// from the tenant row and the timestamp from the database clock, so neither can be supplied
// by the browser. waiver_acceptances has no write policies at all, so this RPC is the only
// door — the same shape the money tables use, and for the same reason.
export async function acceptWaiver(): Promise<void> {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  const { error } = await supabase.rpc('accept_waiver', { _tenant: ctx.active.tenant_id })
  // Deliberately not swallowed. If the signature didn't land, the gate must keep asking —
  // silently continuing would leave a client using the app with no record they ever agreed.
  if (error) throw new Error(error.message)

  revalidatePath('/dashboard')
  redirect('/dashboard')
}
