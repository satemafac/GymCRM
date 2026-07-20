-- Reminders for check-ins that are due.
--
-- Compliance is the number this whole feature exists to produce, and a client who forgets
-- is indistinguishable from one who refuses. The nightly cron already knows what's due; it
-- just never told anybody.
--
-- `reminded_at` is the idempotency key. Vercel Cron can fire a job more than once, and the
-- handler can also be retried — without a marker, a flaky night means a client gets the
-- same nag three times, which is the fastest way to get an app muted.

alter table public.check_ins
  add column if not exists reminded_at timestamptz;

-- Partial index: the reminder sweep only ever asks for pending, un-reminded rows, and that
-- is a small slice of a table that grows forever.
create index if not exists check_ins_needs_reminder_idx
  on public.check_ins (tenant_id, due_on)
  where status = 'pending' and reminded_at is null;

-- Claim the check-ins that are due today and not yet reminded, marking them in the SAME
-- statement that returns them.
--
-- The UPDATE ... RETURNING is deliberate: selecting first and updating after leaves a window
-- where two overlapping cron runs both read the same rows and both send. Claiming and
-- returning atomically means a row can only ever be handed to one caller.
--
-- SECURITY DEFINER because the cron runs with no user session. Service-role only — there is
-- no reason for a browser to be able to claim reminders, and granting it to `authenticated`
-- would let any signed-in user burn everyone's reminders without sending them.
create or replace function public.claim_due_check_in_reminders(_tenant uuid)
returns table (
  check_in_id uuid,
  client_id uuid,
  title text,
  due_on date
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _tz    text;
  _today date;
begin
  select l.timezone into _tz
  from public.locations l
  where l.tenant_id = _tenant and l.is_active
  order by l.created_at
  limit 1;

  -- Tenant-local, same as materialize_check_ins. A reminder that goes out at 8pm the day
  -- before because the server thinks it is already tomorrow is worse than none.
  _today := (now() at time zone coalesce(_tz, 'America/New_York'))::date;

  return query
  update public.check_ins c
     set reminded_at = now()
   where c.tenant_id = _tenant
     and c.status = 'pending'
     and c.reminded_at is null
     and c.due_on <= _today
  returning c.id, c.client_id, c.title, c.due_on;
end;
$$;

revoke execute on function public.claim_due_check_in_reminders(uuid) from public, anon, authenticated;
grant execute on function public.claim_due_check_in_reminders(uuid) to service_role;
