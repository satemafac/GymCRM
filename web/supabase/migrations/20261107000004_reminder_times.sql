-- Reminder times the studio chooses (O20b), and a morning reminder on the day a workout is due
-- (O20c). His email of 2026-11-05: "allow customizable reminders — workouts at 5 AM, check-ins in
-- the evening or a custom time".
--
-- Two hours, kept on tenants.policies and read on the studio's clock (its first active location's
-- zone, as every reminder here; Eastern when it has none):
--   check_in_reminder_hour  0–23, default 19 — when a pending check-in is reminded on its due day
--                           (O20a moved it from 3–4 AM to a fixed 7 PM; now it is his to set);
--   workout_reminder_hour   0–23, or null for off — the default, so nobody gets a 5 AM ping until
--                           he chooses it. Studio-wide for now: whether some clients should not
--                           get it is a question he has not answered yet.
--
-- Written only through set_reminder_times, staff-only, like set_tenant_policies: granting UPDATE
-- on the jsonb would let a crafted request rewrite any policy in it. Neither key is quoted by the
-- client agreement, so saving them never re-asks anyone to agree (the agreement's version follows
-- the agreement as read, public._agreement_as_read).

alter type public.notification_type add value if not exists 'workout_reminder';

-- When a workout's morning reminder was claimed, so it is sent once.
alter table public.workout_assignments add column reminded_at timestamptz;

-- ---- setting them ------------------------------------------------------------------------------
create function public.set_reminder_times(_tenant uuid, _check_in_hour integer, _workout_hour integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;
  if _check_in_hour is null or _check_in_hour < 0 or _check_in_hour > 23 then
    raise exception 'the check-in reminder hour must be between 0 and 23';
  end if;
  if _workout_hour is not null and (_workout_hour < 0 or _workout_hour > 23) then
    raise exception 'the workout reminder hour must be between 0 and 23, or none';
  end if;

  update public.tenants
     set policies = policies
       || jsonb_build_object('check_in_reminder_hour', _check_in_hour)
       || jsonb_build_object('workout_reminder_hour', _workout_hour)
   where id = _tenant;
end;
$$;

revoke execute on function public.set_reminder_times(uuid, integer, integer) from public, anon;
grant execute on function public.set_reminder_times(uuid, integer, integer) to authenticated, service_role;

-- ---- check-ins: at his hour, not a fixed 7 PM -----------------------------------------------------
-- Same signature and the same rule as 20261106000001, with 19:00 replaced by the studio's hour.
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
  _hour  integer;
begin
  select l.timezone into _tz
  from public.locations l
  where l.tenant_id = _tenant and l.is_active
  order by l.created_at
  limit 1;

  select (t.policies ->> 'check_in_reminder_hour')::integer into _hour
  from public.tenants t
  where t.id = _tenant;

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
     and _now >= c.due_on + make_time(coalesce(_hour, 19), 0, 0)
  returning c.id, c.client_id, c.title, c.due_on;
end;
$$;

revoke execute on function public.claim_due_check_in_reminders(uuid) from public, anon, authenticated;
grant execute on function public.claim_due_check_in_reminders(uuid) to service_role;

-- ---- workouts: the morning a workout is due ------------------------------------------------------
-- Today's workouts not yet started, for clients still on the roster, from his hour — and only for
-- three hours after it. A "morning" reminder that arrives at 6 PM, because the setting was switched
-- on then or the hourly run was down all day, is noise; that day is skipped instead. Marked in the
-- statement that returns them, so an overlapping or repeated run cannot send twice.
create function public.claim_due_workout_reminders(_tenant uuid)
returns table (assignment_id uuid, client_id uuid, title text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _tz    text;
  _now   timestamp;
  _today date;
  _hour  integer;
  _at    timestamp;
begin
  select (t.policies ->> 'workout_reminder_hour')::integer into _hour
  from public.tenants t
  where t.id = _tenant;
  if _hour is null then
    return;  -- off
  end if;

  select l.timezone into _tz
  from public.locations l
  where l.tenant_id = _tenant and l.is_active
  order by l.created_at
  limit 1;

  _now := now() at time zone coalesce(_tz, 'America/New_York');
  _today := _now::date;
  _at := _today + make_time(_hour, 0, 0);
  if _now < _at or _now >= _at + interval '3 hours' then
    return;
  end if;

  return query
  update public.workout_assignments a
     set reminded_at = now()
   where a.tenant_id = _tenant
     and a.reminded_at is null
     and a.scheduled_on = _today
     and a.status = 'assigned'
     and exists (
       select 1 from public.tenant_members m
        where m.tenant_id = _tenant and m.user_id = a.client_id and m.role = 'client' and m.status = 'active'
     )
  returning a.id, a.client_id, a.title;
end;
$$;

revoke execute on function public.claim_due_workout_reminders(uuid) from public, anon, authenticated;
grant execute on function public.claim_due_workout_reminders(uuid) to service_role;
