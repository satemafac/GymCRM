-- Programs ending (O26). His call of 2026-11-07: every 6–8 weeks he forgets to write the next
-- block (10:05–11:25). His email of 2026-11-24 asked for the same thing in his spreadsheet: "highlights
-- or notifications when a phase ends ... to signal when it is time to update a program".
--
-- A client's CURRENT block is their latest-starting program enrolment that was not stopped early
-- (client_programs, 20261012000001). It runs out on the last day of its last week:
-- start_on + weeks × 7 − 1. Putting them on their next block makes the next one current, so the
-- reminder goes away by itself. Workouts assigned one at a time are not a block and are not
-- tracked here: a reminder every time a single workout is the last one dated would be noise.
--
--   programs_ending — Today's "Programs ending" card: current blocks ending within the next 7
--     days, or that ran out in the last 14 with nothing next. Staff-only, SECURITY INVOKER like
--     nutrition_roster (20261107000001): a client calling it gets nothing back. One row per
--     client, worked out here, so the card never reads a workspace's worth of rows.
--
--   claim_programs_ending — the daily heads-up to the trainer, once per block, from 7 days before
--     its end through the end day itself (a block assigned with 3 days left is still worth a
--     notice; one already over is not news). Marked in the statement that returns it
--     (refresh_noticed_at), so a repeated or overlapping run cannot send twice. Returns the studio's
--     date it used, so the notice is worded from the same day. Service role only.

alter type public.notification_type add value if not exists 'program_ending';

alter table public.client_programs add column if not exists refresh_noticed_at timestamptz;

create function public.programs_ending(_tenant uuid, _today date)
returns table (client_id uuid, client_program_id uuid, title text, ends_on date)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.client_id, c.id, c.title, c.ends_on
    from (
      select distinct on (cp.client_id)
             cp.client_id, cp.id, cp.title, cp.start_on + cp.weeks * 7 - 1 as ends_on
        from public.client_programs cp
        join public.tenant_members m
          on m.tenant_id = cp.tenant_id and m.user_id = cp.client_id
         and m.role = 'client' and m.status = 'active'
       where cp.tenant_id = _tenant
         and cp.ended_at is null
         and public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[])
       order by cp.client_id, cp.start_on desc, cp.created_at desc
    ) c
   where c.ends_on between _today - 14 and _today + 7
$$;

revoke execute on function public.programs_ending(uuid, date) from public, anon;
grant execute on function public.programs_ending(uuid, date) to authenticated, service_role;

create function public.claim_programs_ending(_tenant uuid)
returns table (client_id uuid, client_program_id uuid, title text, ends_on date, today date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _tz    text;
  _today date;
begin
  -- The studio's date, as every reminder reads it (claim_due_workout_reminders, 20261107000004).
  select l.timezone into _tz
    from public.locations l
   where l.tenant_id = _tenant and l.is_active
   order by l.created_at
   limit 1;
  _today := (now() at time zone coalesce(_tz, 'America/New_York'))::date;

  return query
  with current_block as (
    select distinct on (cp.client_id)
           cp.id, cp.start_on + cp.weeks * 7 - 1 as ends_on, cp.refresh_noticed_at
      from public.client_programs cp
      join public.tenant_members m
        on m.tenant_id = cp.tenant_id and m.user_id = cp.client_id
       and m.role = 'client' and m.status = 'active'
     where cp.tenant_id = _tenant
       and cp.ended_at is null
     order by cp.client_id, cp.start_on desc, cp.created_at desc
  )
  update public.client_programs cp
     set refresh_noticed_at = now()
    from current_block b
   where cp.id = b.id
     and b.refresh_noticed_at is null
     and b.ends_on between _today and _today + 7
  returning cp.client_id, cp.id, cp.title, b.ends_on, _today;
end;
$$;

revoke execute on function public.claim_programs_ending(uuid) from public, anon, authenticated;
grant execute on function public.claim_programs_ending(uuid) to service_role;
