import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import { getProgressReportData, getSentReport } from '@/lib/progress-report-data'
import { periodLabel } from '@/lib/progress-report'
import { ProgressReportView } from '@/components/progress/progress-report-view'
import { formatDay } from '@/lib/utils'

/**
 * A sent progress report (O31), as the client, their guardian or the trainer opens it — the link in
 * the notice and the email. RLS decides: anyone else gets "not found". The numbers are worked out
 * now from the period's history, as the viewer, so the report is the truth about those months.
 */
export default async function ProgressReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  const report = await getSentReport(supabase, id)
  if (!report) notFound()

  const [data, { data: person }] = await Promise.all([
    getProgressReportData(supabase, report.tenantId, report.clientId, report.from, report.to),
    supabase.from('profiles').select('full_name, email').eq('id', report.clientId).maybeSingle(),
  ])
  const name = (person?.full_name as string | null) || (person?.email as string | null) || 'Progress report'
  const back = ctx.isCoach ? `/dashboard/clients/${report.clientId}/report` : '/dashboard'

  return (
    <>
      <Link href={back} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg">
        <ArrowLeftIcon className="h-4 w-4" aria-hidden />
        {ctx.isCoach ? name : 'Today'}
      </Link>
      <p className="mt-1 text-xs tabular-nums text-subtle">{`Sent ${formatDay(report.sentAt)}`}</p>
      <div className="mt-3">
        <ProgressReportView data={data} clientName={name} periodText={periodLabel(report.from, report.to)} note={report.note} />
      </div>
    </>
  )
}
