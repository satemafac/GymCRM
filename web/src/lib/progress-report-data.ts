// Progress reports (O31, 20261126000001): reads, as whoever is viewing — RLS decides whose history
// and which reports they can see. The numbers come from progress_report_data, worked out in SQL.
import type { createClient } from '@/lib/supabase/server'
import { readReportData, type ReportData } from '@/lib/progress-report'

type Db = Awaited<ReturnType<typeof createClient>>

export async function getProgressReportData(
  db: Db,
  tenantId: string,
  clientId: string,
  from: string,
  to: string,
): Promise<ReportData> {
  const { data, error } = await db.rpc('progress_report_data', { _tenant: tenantId, _client: clientId, _from: from, _to: to })
  if (error) throw new Error(`progress_report_data: ${error.message}`)
  return readReportData(data)
}

export type SentReport = {
  id: string
  tenantId: string
  clientId: string
  from: string
  to: string
  note: string | null
  sentAt: string
}

const toReport = (r: Record<string, unknown>): SentReport => ({
  id: r.id as string,
  tenantId: r.tenant_id as string,
  clientId: r.client_id as string,
  from: r.period_from as string,
  to: r.period_to as string,
  note: (r.note as string | null) ?? null,
  sentAt: r.sent_at as string,
})
const COLUMNS = 'id, tenant_id, client_id, period_from, period_to, note, sent_at'

/** One sent report — null when it doesn't exist or isn't the viewer's to see. */
export async function getSentReport(db: Db, id: string): Promise<SentReport | null> {
  const { data } = await db.from('progress_reports').select(COLUMNS).eq('id', id).maybeSingle()
  return data ? toReport(data) : null
}

/** A client's sent reports, newest first. */
export async function getClientReports(db: Db, tenantId: string, clientId: string, limit = 12): Promise<SentReport[]> {
  const { data } = await db
    .from('progress_reports')
    .select(COLUMNS)
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .order('sent_at', { ascending: false })
    .limit(limit)
  return (data ?? []).map(toReport)
}

export type ReportDue = { clientId: string; lastSentOn: string | null; firstTrainedOn: string }

/** Today's "Progress reports due" — staff-only in SQL; anyone else gets an empty list. */
export async function getReportsDue(db: Db, tenantId: string, today: string): Promise<ReportDue[]> {
  const { data, error } = await db.rpc('progress_reports_due', { _tenant: tenantId, _today: today })
  if (error) throw new Error(`progress_reports_due: ${error.message}`)
  return ((data ?? []) as { client_id: string; last_sent_on: string | null; first_trained_on: string }[]).map((r) => ({
    clientId: r.client_id,
    lastSentOn: r.last_sent_on,
    firstTrainedOn: r.first_trained_on,
  }))
}
