-- Check-in reminders go out in the evening of the due day, not at 3 AM (O20a, his email of
-- 2026-11-05: "shift check-in reminders to the evening so clients have completed their day's
-- activities").
--
-- The reminder was claimed by whichever cron run came first on the due day, and the only run was
-- the daily one at 08:00 UTC — 4 AM in the studio's summer, 3 AM since the clocks went back. Now
-- a pending check-in is claimed once 7 PM has come on its due day, on the studio's own clock
-- (its first active location's zone, as before; Eastern when it has none). The cron runs hourly,
-- so the reminder lands between 7 and 8 PM. Making the hour his to set is O20b.
--
-- A check-in due on an earlier day that is somehow still pending (the same hourly run flags those
-- missed first) is past its evening already, so it is still claimed, as it was before.
--
-- Same signature, still SECURITY DEFINER with an empty search_path, still service-role only.

create or replace function public.claim_due_check_in_reminders(_tenant uuid)
returns table (check_in_id uuid, client_id uuid, title text, due_on date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _tz    text;
  _now   timestamp;
  _today date;
begin
  select l.timezone into _tz
  from public.locations l
  where l.tenant_id = _tenant and l.is_active
  order by l.created_at
  limit 1;

  -- Tenant-local, same as materialize_check_ins. A reminder that goes out at 8pm the day
  -- before because the server thinks it is already tomorrow is worse than none.
  _now := now() at time zone coalesce(_tz, 'America/New_York');
  _today := _now::date;

  return query
  update public.check_ins c
     set reminded_at = now()
   where c.tenant_id = _tenant
     and c.status = 'pending'
     and c.reminded_at is null
     and c.due_on <= _today
     and _now >= c.due_on + time '19:00'
  returning c.id, c.client_id, c.title, c.due_on;
end;
$$;

revoke execute on function public.claim_due_check_in_reminders(uuid) from public, anon, authenticated;
grant execute on function public.claim_due_check_in_reminders(uuid) to service_role;
