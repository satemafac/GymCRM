import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getThread } from '@/lib/message-data'
import { Thread } from '@/components/messages/thread'

/**
 * One conversation, by client id.
 *
 * Staff reach any client's thread here. A client reaches their own (`me`) or a dependent's
 * they manage. Anyone else gets a 404 rather than a permission error: whether a given client
 * id has a conversation is itself not something a stranger should be able to learn.
 */
export default async function ThreadPage({ params }: { params: Promise<{ clientId: string }> }) {
  const ctx = await getSessionContext()
  if (!ctx?.active || !ctx.profileId) redirect('/dashboard')
  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const { clientId: raw } = await params
  const clientId = raw === 'me' ? ctx.profileId : raw

  // Not a uuid, and not "me": nothing to look up.
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) notFound()

  // Who this is with, and whether the viewer may see it at all. For staff: an active client
  // of this tenant. For a client: themselves, or someone they manage. `manages_client` is the
  // same predicate the table's RLS uses, so the page and the policy cannot disagree.
  const { data: person } = await supabase
    .from('profiles')
    .select('id, full_name, email')
    .eq('id', clientId)
    .maybeSingle()
  if (!person) notFound()

  if (ctx.isCoach) {
    const { data: member } = await supabase
      .from('tenant_members')
      .select('user_id')
      .eq('tenant_id', tenantId)
      .eq('user_id', clientId)
      .eq('role', 'client')
      .eq('status', 'active')
      .maybeSingle()
    if (!member) notFound()
  } else {
    const { data: mayManage } = await supabase.rpc('manages_client', { _client: clientId })
    if (mayManage !== true) notFound()
  }

  const initial = await getThread(supabase, tenantId, clientId)
  const clientName = (person.full_name as string) || (person.email as string) || 'Client'
  const tenantName = ctx.active.tenants?.name ?? 'Your trainer'
  const isSelf = clientId === ctx.profileId

  return (
    <>
      <Link
        href={ctx.isCoach ? '/dashboard/messages' : '/dashboard/messages'}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden />
        Messages
      </Link>
      <h1 className="mt-1 text-2xl font-semibold text-fg">
        {ctx.isCoach ? clientName : isSelf ? tenantName : `About ${clientName}`}
      </h1>
      {ctx.isCoach && (
        <Link
          href={`/dashboard/clients/${clientId}`}
          className="mt-1 inline-flex min-h-11 items-center text-sm text-accent transition-opacity hover:opacity-80"
        >
          View their profile
        </Link>
      )}
      <div className="mt-4">
        <Thread
          tenantId={tenantId}
          clientId={clientId}
          initial={initial}
          viewerIsStaff={ctx.isCoach}
          otherName={ctx.isCoach ? clientName : tenantName}
        />
      </div>
    </>
  )
}
