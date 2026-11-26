import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getProfile } from '@/lib/profile-data'
import { tenantToday } from '@/lib/check-in-data'
import { getClientReports, getProgressReportData } from '@/lib/progress-report-data'
import { DEFAULT_MONTHS, PERIOD_CHOICES, periodFor, periodLabel } from '@/lib/progress-report'
import { ProgressReportView } from '@/components/progress/progress-report-view'
import { SendReportForm } from '@/components/progress/send-report-form'
import { cn, formatDay } from '@/lib/utils'

/**
 * A client's progress report, for the trainer (O31): pick the period, read it, add a note, send it.
 * Staff-only; the numbers are the client's own history for the period (progress_report_data).
 */
export default async function ClientReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ months?: string }>
}) {
  const { id } = await params
  const { months: m } = await searchParams
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')
  if (!ctx.isCoach) redirect('/dashboard')

  const supabase = await createClient()
  const tenantId = ctx.active.tenant_id
  const profile = await getProfile(supabase, id)
  if (!profile) notFound()
  const name = profile.fullName || profile.email || 'Client'
  const firstName = name.split(' ')[0]

  const months = (PERIOD_CHOICES as readonly number[]).includes(Number(m)) ? Number(m) : DEFAULT_MONTHS
  const today = await tenantToday(supabase, tenantId)
  const { from, to } = periodFor(today, months)
  const [data, sent] = await Promise.all([
    getProgressReportData(supabase, tenantId, id, from, to),
    getClientReports(supabase, tenantId, id),
  ])

  return (
    <>
      <Link
        href={`/dashboard/clients/${id}#training`}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden />
        {name}
      </Link>

      <nav aria-label="Report period" className="mt-2 flex flex-wrap gap-2">
        {PERIOD_CHOICES.map((n) => (
          <Link
            key={n}
            href={`/dashboard/clients/${id}/report?months=${n}`}
            aria-current={n === months ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center rounded-full border px-4 text-sm transition-[transform,color,border-color] duration-150 active:scale-[0.98]',
              n === months ? 'border-brand bg-brand/10 text-fg' : 'border-border text-muted hover:border-border-strong hover:text-fg',
            )}
          >
            {`${n} months`}
          </Link>
        ))}
      </nav>

      <div className="mt-4 space-y-4">
        <ProgressReportView data={data} clientName={name} periodText={periodLabel(from, to)} />
        <SendReportForm clientId={id} firstName={firstName} from={from} to={to} />

        {sent.length > 0 && (
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <h3 className="text-sm font-medium uppercase tracking-wide text-muted">Sent before</h3>
            <ul className="mt-2 space-y-1">
              {sent.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/dashboard/progress/${r.id}`}
                    className="flex min-h-11 items-center justify-between gap-3 text-sm text-fg transition-colors hover:text-brand"
                  >
                    <span>{periodLabel(r.from, r.to)}</span>
                    <span className="text-xs tabular-nums text-muted">{`sent ${formatDay(r.sentAt)}`}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}
