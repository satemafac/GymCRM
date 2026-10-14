-- Programmes: workouts arranged across weeks and days, put on a client from a start date.
--
-- Terrence, 2026-10-04 (O4, O6): "workouts arranged across weeks and days, assigned as one
-- programme so the client sees a programme, not loose workouts" — HubFit's Calendar programme,
-- a 3-month beginner plan on days 1, 2, 4 and 5 of every week. A recurring workout falls out of
-- it: a programme whose weeks repeat. (Selling one — O8 — is the next step, on this model.)
--
-- THE MODEL — copies, at both steps (competitor-ux-notes §8a, directive 8):
--
--   library workout --(add to a day)--> the programme's own copy --(assign)--> the client's copy
--
--   * A programme day holds its OWN copy of a workout (workout_templates.scope = 'program'), so
--     editing the library never reaches into a programme, and week 3 can carry different
--     numbers from week 1 — which periodisation (O9) is entirely about.
--   * Assigning copies every day into the client's calendar (scope = 'client'), one copy per
--     dated workout. Editing the programme afterwards leaves clients already on it alone, and any
--     one client's week can be adjusted without touching anyone else's. HubFit, Trainerize and
--     TrueCoach all work this way; the shared alternative breaks clients' calendars the moment a
--     day is deleted.
--   Either way an assignment still points at an ordinary workout_template, so the player, offline
--   logging, the rest timer, PRs and history need nothing new.
--
-- WHAT STAYS: `workout_assignments.program_id` keeps its meaning — set only when a PURCHASE
-- created the workout. The in-person gate (20260822000003, 20260909000002) reads it as "bought",
-- so a programme a trainer assigns leaves it null and stays subject to his rule ("if they're in
-- person, I'm not assigning them nothing"). Enrolment is a separate link: client_program_id.
-- Products sold before this ('fixed' programmes, an ordered list in program_templates) keep
-- working exactly as they did.

-- ---------------------------------------------------------------------------------------------
-- 1. A programme can exist without being for sale.
-- ---------------------------------------------------------------------------------------------

alter table public.programs
  add column if not exists kind text not null default 'fixed',
  add column if not exists weeks integer not null default 1;

alter table public.programs
  add constraint programs_kind check (kind in ('fixed', 'calendar')),
  add constraint programs_weeks_range check (weeks between 1 and 52);

-- Price and address become what SELLING needs, not what existing needs.
alter table public.programs alter column price_cents drop not null;
alter table public.programs alter column slug drop not null;
alter table public.programs drop constraint if exists programs_price_positive;
alter table public.programs
  add constraint programs_price_positive check (price_cents is null or price_cents > 0),
  -- Every row sold so far has both, so this holds for existing data.
  add constraint programs_sellable check (not is_published or (price_cents is not null and slug is not null));

-- ---------------------------------------------------------------------------------------------
-- 2. Whose workout is this? The library's, a programme day's, or one client's.
-- ---------------------------------------------------------------------------------------------

alter table public.workout_templates
  add column if not exists scope text not null default 'library',
  add column if not exists program_id uuid references public.programs (id) on delete cascade;

alter table public.workout_templates
  add constraint workout_templates_scope check (scope in ('library', 'program', 'client')),
  -- A programme day's workout belongs to exactly one programme; nothing else belongs to one.
  add constraint workout_templates_scope_owner check ((scope = 'program') = (program_id is not null));

create index if not exists workout_templates_library_idx
  on public.workout_templates (tenant_id, name) where scope = 'library';

-- A workout can only belong to a programme in its own workspace.
create or replace function public.workout_templates_owner_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.program_id is not null and not exists (
    select 1 from public.programs p where p.id = new.program_id and p.tenant_id = new.tenant_id
  ) then
    raise exception 'that programme is not in this workspace';
  end if;
  return new;
end;
$$;

revoke execute on function public.workout_templates_owner_guard() from public, anon, authenticated;

drop trigger if exists workout_templates_owner_guard on public.workout_templates;
create trigger workout_templates_owner_guard
  before insert or update of program_id, tenant_id on public.workout_templates
  for each row execute function public.workout_templates_owner_guard();

-- ---------------------------------------------------------------------------------------------
-- 3. The schedule: which workout falls on which day of which week.
-- ---------------------------------------------------------------------------------------------

create table public.program_workouts (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  program_id  uuid not null references public.programs (id) on delete cascade,
  week        integer not null,
  -- Day 1 is the programme's first day, whatever weekday the client starts on — HubFit's grid
  -- and his own words ("day 1, 2, 4, 5 of each week").
  day         integer not null,
  position    integer not null default 0,
  -- The programme's own copy. Deleting the workout takes its place in the schedule with it.
  template_id uuid not null unique references public.workout_templates (id) on delete cascade,
  created_at  timestamptz not null default now(),
  constraint program_workouts_week check (week between 1 and 52),
  constraint program_workouts_day check (day between 1 and 7)
);

create index program_workouts_program_idx
  on public.program_workouts (program_id, week, day, position);

-- A day's workout must be this programme's own copy, in its workspace, within its weeks. One
-- trigger rather than the same checks copied into every function that writes a day.
create or replace function public.program_workouts_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _weeks integer;
begin
  select p.weeks into _weeks
    from public.programs p
   where p.id = new.program_id and p.tenant_id = new.tenant_id and p.kind = 'calendar';
  if not found then
    raise exception 'that programme is not in this workspace';
  end if;
  if new.week > _weeks then
    raise exception 'that week is not in this programme';
  end if;
  if not exists (
    select 1 from public.workout_templates t
     where t.id = new.template_id and t.scope = 'program' and t.program_id = new.program_id
       and t.tenant_id = new.tenant_id
  ) then
    raise exception 'that workout does not belong to this programme';
  end if;
  return new;
end;
$$;

revoke execute on function public.program_workouts_guard() from public, anon, authenticated;

create trigger program_workouts_guard
  before insert or update on public.program_workouts
  for each row execute function public.program_workouts_guard();

alter table public.program_workouts enable row level security;

-- Staff only: a client never reads the master programme, only the copies in their calendar.
create policy program_workouts_staff on public.program_workouts
  for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

grant select, insert, update, delete on public.program_workouts to authenticated;
grant select, insert, update, delete on public.program_workouts to service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. A client on a programme.
-- ---------------------------------------------------------------------------------------------

create table public.client_programs (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  -- Set null, not restrict: deleting a programme must not take a client's calendar with it,
  -- and the title and length below keep their programme readable after it is gone.
  program_id  uuid references public.programs (id) on delete set null,
  client_id   uuid not null references public.profiles (id) on delete cascade,
  title       text not null,
  weeks       integer not null,
  start_on    date not null,
  -- Set when a purchase put them on it (O8, next).
  purchase_id uuid references public.program_purchases (id) on delete set null,
  created_by  uuid references public.profiles (id) on delete set null default public.current_profile_id(),
  created_at  timestamptz not null default now(),
  -- Stopped early by the trainer. Finished programmes are not "ended" — they simply run out.
  ended_at    timestamptz
);

create index client_programs_client_idx on public.client_programs (tenant_id, client_id, start_on desc);
create index client_programs_program_idx on public.client_programs (program_id);

-- The client must be on this workspace's roster, and the programme in this workspace — the
-- write policy checks the caller, not the target (the hole 20260926000002 and the tasks guard
-- close the same way).
create or replace function public.client_programs_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.tenant_members m
     where m.tenant_id = new.tenant_id and m.user_id = new.client_id
       and m.role = 'client' and m.status = 'active'
  ) then
    raise exception 'that client is not on your roster';
  end if;
  if new.program_id is not null and not exists (
    select 1 from public.programs p where p.id = new.program_id and p.tenant_id = new.tenant_id
  ) then
    raise exception 'that programme is not in this workspace';
  end if;
  return new;
end;
$$;

revoke execute on function public.client_programs_guard() from public, anon, authenticated;

create trigger client_programs_guard
  before insert or update of client_id, program_id, tenant_id on public.client_programs
  for each row execute function public.client_programs_guard();

alter table public.client_programs enable row level security;

create policy client_programs_staff on public.client_programs
  for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

-- A client (or their guardian) sees the programmes they are on — the title and the week they
-- are in. Read-only: what they do lives in their assignments.
create policy client_programs_own_select on public.client_programs
  for select to authenticated
  using (public.manages_client(client_id));

grant select, insert, update, delete on public.client_programs to authenticated;
grant select, insert, update, delete on public.client_programs to service_role;

alter table public.workout_assignments
  add column if not exists client_program_id uuid references public.client_programs (id) on delete set null;

create index if not exists workout_assignments_client_program_idx
  on public.workout_assignments (client_program_id) where client_program_id is not null;

-- A client's copy exists for one assignment. When that assignment goes (a programme stopped, a
-- client removed), the copy goes too, rather than lingering unseen.
create or replace function public.workout_assignments_drop_client_copy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.template_id is not null then
    delete from public.workout_templates t
     where t.id = old.template_id
       and t.scope = 'client'
       and not exists (select 1 from public.workout_assignments a where a.template_id = t.id);
  end if;
  return old;
end;
$$;

revoke execute on function public.workout_assignments_drop_client_copy() from public, anon, authenticated;

create trigger workout_assignments_drop_client_copy
  after delete on public.workout_assignments
  for each row execute function public.workout_assignments_drop_client_copy();

-- ---------------------------------------------------------------------------------------------
-- 5. Building a programme. Invoker rights throughout: RLS stays the boundary, and every one of
--    these is several writes that must land together or not at all.
-- ---------------------------------------------------------------------------------------------

-- Put a workout on a day: a copy of one from the library (keeping its name), or a blank one.
create or replace function public.program_add_workout(
  _program uuid,
  _week    integer,
  _day     integer,
  _source  uuid default null,
  _name    text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  p        public.programs%rowtype;
  src_name text;
  tpl      uuid;
  pos      integer;
  placed   uuid;
begin
  select * into p from public.programs where id = _program;
  if not found or p.kind <> 'calendar' then
    raise exception 'programme not found' using errcode = 'P0002';
  end if;
  if _week is null or _week < 1 or _week > p.weeks then
    raise exception 'that week is not in this programme';
  end if;
  if _day is null or _day < 1 or _day > 7 then
    raise exception 'pick a day from 1 to 7';
  end if;

  if _source is not null then
    select t.name into src_name from public.workout_templates t
     where t.id = _source and t.tenant_id = p.tenant_id;
    if not found then
      raise exception 'workout not found' using errcode = 'P0002';
    end if;
    tpl := public.copy_workout_template(_source, coalesce(nullif(btrim(_name), ''), src_name));
  else
    insert into public.workout_templates (tenant_id, name, created_by)
    values (p.tenant_id, left(coalesce(nullif(btrim(_name), ''), 'Workout'), 120), public.current_profile_id())
    returning id into tpl;
  end if;

  update public.workout_templates set scope = 'program', program_id = p.id where id = tpl;

  select coalesce(max(pw.position) + 1, 0) into pos
    from public.program_workouts pw
   where pw.program_id = p.id and pw.week = _week and pw.day = _day;

  insert into public.program_workouts (tenant_id, program_id, week, day, position, template_id)
  values (p.tenant_id, p.id, _week, _day, pos, tpl)
  returning id into placed;

  update public.programs set updated_at = now() where id = p.id;
  return placed;
end;
$$;

-- Add a week after week `_after` (0 puts it first). With `_copy`, it repeats week `_after` —
-- build week 1 once, then "repeat" it into a 12-week block. Later weeks move down one.
create or replace function public.program_add_week(
  _program uuid,
  _after   integer,
  _copy    boolean default false
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  p   public.programs%rowtype;
  r   record;
  tpl uuid;
begin
  select * into p from public.programs where id = _program;
  if not found or p.kind <> 'calendar' then
    raise exception 'programme not found' using errcode = 'P0002';
  end if;
  if _after is null or _after < 0 or _after > p.weeks then
    raise exception 'that week is not in this programme';
  end if;
  if _copy and _after < 1 then
    raise exception 'pick a week to repeat';
  end if;
  if p.weeks >= 52 then
    raise exception 'a programme can run 52 weeks at most';
  end if;

  -- Room first, then shift: the day guard checks every row against the programme's length.
  update public.programs set weeks = weeks + 1, updated_at = now() where id = p.id;
  update public.program_workouts set week = week + 1 where program_id = p.id and week > _after;

  if _copy then
    for r in
      select pw.day, pw.position, pw.template_id, t.name
        from public.program_workouts pw
        join public.workout_templates t on t.id = pw.template_id
       where pw.program_id = p.id and pw.week = _after
       order by pw.day, pw.position
    loop
      tpl := public.copy_workout_template(r.template_id, r.name);
      update public.workout_templates set scope = 'program', program_id = p.id where id = tpl;
      insert into public.program_workouts (tenant_id, program_id, week, day, position, template_id)
      values (p.tenant_id, p.id, _after + 1, r.day, r.position, tpl);
    end loop;
  end if;

  return _after + 1;
end;
$$;

-- Remove a week and its workouts; later weeks move up one. A programme keeps at least one.
create or replace function public.program_remove_week(_program uuid, _week integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  p public.programs%rowtype;
begin
  select * into p from public.programs where id = _program;
  if not found or p.kind <> 'calendar' then
    raise exception 'programme not found' using errcode = 'P0002';
  end if;
  if _week is null or _week < 1 or _week > p.weeks then
    raise exception 'that week is not in this programme';
  end if;
  if p.weeks <= 1 then
    raise exception 'a programme needs at least one week';
  end if;

  -- Deleting the programme's copies takes their places in the schedule with them.
  delete from public.workout_templates t
   using public.program_workouts pw
   where pw.template_id = t.id and pw.program_id = p.id and pw.week = _week;
  update public.program_workouts set week = week - 1 where program_id = p.id and week > _week;
  update public.programs set weeks = weeks - 1, updated_at = now() where id = p.id;

  return p.weeks - 1;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 6. Putting a client on it, and taking them off.
-- ---------------------------------------------------------------------------------------------

-- Every day becomes a dated workout in the client's calendar, each its own copy. Day d of week w
-- falls on start + (w - 1) * 7 + (d - 1).
--
-- `_purchase` is for provisioning a sale (next step, run as the service role): it marks the
-- workouts as bought (program_id), which is what lets an in-person buyer see what they paid for.
-- It must be a real purchase of THIS programme by THIS client, so a trainer cannot pass one in
-- to get round the in-person rule.
create or replace function public.assign_program(
  _program  uuid,
  _client   uuid,
  _start    date,
  _purchase uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  p     public.programs%rowtype;
  cp    uuid;
  r     record;
  tpl   uuid;
  made  integer := 0;
begin
  select * into p from public.programs where id = _program;
  if not found or p.kind <> 'calendar' then
    raise exception 'programme not found' using errcode = 'P0002';
  end if;
  if _start is null then
    raise exception 'pick a start date';
  end if;
  if _purchase is not null and not exists (
    select 1 from public.program_purchases pp
     where pp.id = _purchase and pp.program_id = p.id and pp.client_id = _client
  ) then
    raise exception 'that purchase is not for this programme and client';
  end if;

  insert into public.client_programs (tenant_id, program_id, client_id, title, weeks, start_on, purchase_id)
  values (p.tenant_id, p.id, _client, p.title, p.weeks, _start, _purchase)
  returning id into cp;

  for r in
    select pw.week, pw.day, pw.template_id, t.name
      from public.program_workouts pw
      join public.workout_templates t on t.id = pw.template_id
     where pw.program_id = p.id
     order by pw.week, pw.day, pw.position
  loop
    tpl := public.copy_workout_template(r.template_id, r.name);
    update public.workout_templates set scope = 'client' where id = tpl;
    insert into public.workout_assignments
      (tenant_id, client_id, template_id, title, scheduled_on, client_program_id, program_id)
    values
      (p.tenant_id, _client, tpl, r.name, _start + ((r.week - 1) * 7 + (r.day - 1)), cp,
       case when _purchase is not null then p.id end);
    made := made + 1;
  end loop;

  if made = 0 then
    raise exception 'this programme has no workouts yet';
  end if;
  return cp;
end;
$$;

-- Take a client off early. Workouts not yet started leave their calendar (their copies with
-- them, by trigger); anything started, finished or skipped stays — that is their history.
-- Returns how many came off. Stopping twice is a no-op.
create or replace function public.end_client_program(_enrolment uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cp      public.client_programs%rowtype;
  removed integer;
begin
  select * into cp from public.client_programs where id = _enrolment;
  if not found then
    raise exception 'programme not found' using errcode = 'P0002';
  end if;
  if cp.ended_at is not null then
    return 0;
  end if;

  update public.client_programs set ended_at = now() where id = cp.id;
  with gone as (
    delete from public.workout_assignments a
     where a.client_program_id = cp.id and a.status = 'assigned'
    returning 1
  )
  select count(*) into removed from gone;
  return removed;
end;
$$;

-- Revoking from `public` drops the grant every role inherits, so name each caller — the service
-- role on purpose (CLAUDE.md, 2026-08-22): provisioning a sale will call assign_program as it.
revoke execute on function public.program_add_workout(uuid, integer, integer, uuid, text) from public, anon;
revoke execute on function public.program_add_week(uuid, integer, boolean) from public, anon;
revoke execute on function public.program_remove_week(uuid, integer) from public, anon;
revoke execute on function public.assign_program(uuid, uuid, date, uuid) from public, anon;
revoke execute on function public.end_client_program(uuid) from public, anon;
grant execute on function public.program_add_workout(uuid, integer, integer, uuid, text) to authenticated, service_role;
grant execute on function public.program_add_week(uuid, integer, boolean) to authenticated, service_role;
grant execute on function public.program_remove_week(uuid, integer) to authenticated, service_role;
grant execute on function public.assign_program(uuid, uuid, date, uuid) to authenticated, service_role;
grant execute on function public.end_client_program(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 7. "Who made this" is the caller's PROFILE. Since family accounts (20260709000001) a profile
--    has its own id and an auth_user_id; they coincide for every account that can sign in today,
--    which is why using auth.uid() in this week's two new spots never failed — but the codebase
--    says current_profile_id(), and the two should not be left to drift.
-- ---------------------------------------------------------------------------------------------

alter table public.tasks alter column created_by set default public.current_profile_id();

create or replace function public.copy_workout_template(_template uuid, _name text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  src    public.workout_templates%rowtype;
  new_id uuid;
begin
  select * into src from public.workout_templates where id = _template;
  if not found then
    raise exception 'workout not found' using errcode = 'P0002';
  end if;

  -- A copy starts life in the library; callers that want it elsewhere (a programme day, a
  -- client's calendar) re-scope it in the same transaction.
  insert into public.workout_templates (tenant_id, name, notes, created_by)
  values (
    src.tenant_id,
    -- 120 is the name limit the app validates. "(copy)" goes on the end, so a long name loses
    -- its tail rather than the copy marker that tells the two apart.
    coalesce(nullif(btrim(_name), ''), left(src.name, 113) || ' (copy)'),
    src.notes,
    public.current_profile_id()
  )
  returning id into new_id;

  insert into public.workout_template_items
    (tenant_id, template_id, exercise_id, position, group_label, sets, reps, weight, rest_seconds, notes)
  select i.tenant_id, new_id, i.exercise_id, i.position, i.group_label, i.sets, i.reps, i.weight,
         i.rest_seconds, i.notes
    from public.workout_template_items i
   where i.template_id = src.id;

  return new_id;
end;
$$;
