-- Recurring sessions (O5): book a client into the same slot every week.
--
-- Terrence, 2026-10-04: "like a recurring Teams meeting", stopping when their sessions run
-- out. How a series ends was left open (meeting §5.3) — a date, a number of sessions, or the
-- credits — so all three are offered, the credits by default. And because a booking takes its
-- credit when it is made, every series also stops when the credits do: no path in this app lets
-- a balance go below zero, and a series is not the place to start.
--
-- A series is a rule plus ordinary bookings. Each week is a normal `bookings` row, made with
-- create_booking's checks (staff only, a client on the roster, neither of them in two places at
-- once) and paid for the same way (one credit, now). So nothing that reads bookings — Today, the
-- client's list, the calendar feed, reports, complete / no-show / cancel — needs to know series
-- exist; `series_id` is there so a series can be shown, and stopped, as one thing.

create table public.booking_series (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  client_id   uuid not null references public.profiles (id) on delete cascade,
  trainer_id  uuid references public.profiles (id) on delete set null,
  location_id uuid references public.locations (id) on delete set null,
  -- The slot on the studio's wall clock, so a 6 PM session is still at 6 PM after the clocks
  -- change. Every week is worked out from these three, never by adding 7 × 24 hours.
  first_on    date not null,
  starts_time time not null,
  time_zone   text not null,
  minutes     integer not null,
  ends        text not null,
  count       integer,
  until_on    date,
  note        text,
  created_by  uuid references public.profiles (id) on delete set null default public.current_profile_id(),
  created_at  timestamptz not null default now(),
  stopped_at  timestamptz,
  stopped_by  uuid references public.profiles (id) on delete set null,
  constraint booking_series_minutes check (minutes between 15 and 240),
  constraint booking_series_ends check (ends in ('credits', 'count', 'date')),
  constraint booking_series_end_value check (
    (ends = 'count') = (count is not null) and (ends = 'date') = (until_on is not null)
  ),
  constraint booking_series_count check (count is null or count between 1 and 52),
  constraint booking_series_until check (until_on is null or until_on >= first_on),
  constraint booking_series_note check (note is null or char_length(note) <= 500)
);

create index booking_series_client_idx on public.booking_series (tenant_id, client_id);

alter table public.bookings
  add column if not exists series_id uuid references public.booking_series (id) on delete set null;
create index if not exists bookings_series_idx on public.bookings (series_id) where series_id is not null;

alter table public.booking_series enable row level security;

-- Read by the workspace's staff and by the client (or the guardian of a family member), as
-- bookings are. There are no write policies: a series is made and stopped only by the two
-- functions below, which do the credit work.
create policy booking_series_select on public.booking_series for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- Default privileges are revoked in this project: name every role, service_role included.
grant select on public.booking_series to authenticated;
grant select, insert, update, delete on public.booking_series to service_role;

-- Book a weekly series. Returns what was booked and what was not, so the trainer is told
-- exactly which weeks were skipped and why the series stopped where it did.
--
--   ends = 'credits'  as many weeks as their balance pays for (a year ahead at most)
--   ends = 'count'    _count sessions, skipping a clashing week rather than losing it
--   ends = 'date'     every week up to and including _until_on
--
-- A week is skipped, not booked over, when the client or the trainer already has a session
-- then, or the trainer has blocked that time off. Every kind stops when the credits run out.
create function public.create_booking_series(
  _tenant     uuid,
  _client     uuid,
  _location   uuid,
  _trainer    uuid,
  _first_on   date,
  _starts_time time,
  _minutes    integer,
  _time_zone  text,
  _ends       text,
  _count      integer default null,
  _until_on   date default null,
  _note       text default null
)
returns table (series_id uuid, booked timestamptz[], skipped jsonb, stopped_by text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _series  uuid;
  _week    integer := 0;
  _start   timestamptz;
  _end     timestamptz;
  _balance integer;
  _booked  timestamptz[] := '{}';
  _skipped jsonb := '[]'::jsonb;
  _why     text;
  _reason  text;
  _b       public.bookings;
begin
  if not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;
  if _client is null then
    raise exception 'pick a client';
  end if;
  if not exists (
    select 1 from public.tenant_members
    where tenant_id = _tenant and user_id = _client and status = 'active'
  ) then
    raise exception 'not a member of this tenant';
  end if;
  if _ends is null or _ends not in ('credits', 'count', 'date') then
    raise exception 'pick how the weekly sessions end';
  end if;
  if _ends = 'count' and (_count is null or _count not between 1 and 52) then
    raise exception 'pick between 1 and 52 sessions';
  end if;
  if _ends = 'date' and (_until_on is null or _until_on < _first_on) then
    raise exception 'pick an end date after the first session';
  end if;
  if _minutes is null or _minutes not between 15 and 240 then
    raise exception 'invalid session length';
  end if;
  if ((_first_on + _starts_time) at time zone _time_zone) <= now() then
    raise exception 'the first session has to be in the future';
  end if;

  insert into public.booking_series (
    tenant_id, client_id, trainer_id, location_id, first_on, starts_time, time_zone, minutes,
    ends, count, until_on, note
  )
  values (
    _tenant, _client, _trainer, _location, _first_on, _starts_time, _time_zone, _minutes,
    _ends, case when _ends = 'count' then _count end, case when _ends = 'date' then _until_on end,
    nullif(btrim(coalesce(_note, '')), '')
  )
  returning id into _series;

  -- The balance, locked and spent as the weeks are booked. _apply_credit would refuse the
  -- booking that took it below zero anyway; counting down here ends the series cleanly there
  -- instead of failing the whole thing.
  select cb.balance into _balance
  from public.credit_balances cb
  where cb.tenant_id = _tenant and cb.client_id = _client
  for update;
  _balance := coalesce(_balance, 0);

  loop
    if _ends = 'count' and coalesce(array_length(_booked, 1), 0) >= _count then
      _reason := 'count';
      exit;
    end if;
    if _ends = 'date' and _first_on + 7 * _week > _until_on then
      _reason := 'date';
      exit;
    end if;
    if _balance <= 0 then
      _reason := 'credits';
      exit;
    end if;
    if _week >= 52 then
      _reason := 'year';
      exit;
    end if;

    -- The wall-clock slot on this week's date, read in the studio's zone: DST-correct.
    _start := ((_first_on + 7 * _week) + _starts_time) at time zone _time_zone;
    _end := _start + make_interval(mins => _minutes);

    _why := case
      when exists (
        select 1 from public.bookings b
        where b.tenant_id = _tenant and b.client_id = _client
          and b.status in ('requested', 'confirmed')
          and tstzrange(b.starts_at, b.ends_at) && tstzrange(_start, _end)
      ) then 'client'
      when _trainer is not null and exists (
        select 1 from public.bookings b
        where b.tenant_id = _tenant and b.trainer_id = _trainer
          and b.status in ('requested', 'confirmed')
          and tstzrange(b.starts_at, b.ends_at) && tstzrange(_start, _end)
      ) then 'trainer'
      when exists (
        select 1 from public.availability_blocks ab
        where ab.tenant_id = _tenant
          and (ab.location_id is null or ab.location_id = _location)
          and (ab.trainer_id is null or ab.trainer_id = _trainer)
          and tstzrange(ab.starts_at, ab.ends_at) && tstzrange(_start, _end)
      ) then 'time_off'
    end;

    if _why is not null then
      _skipped := _skipped || jsonb_build_object('at', _start, 'why', _why);
    else
      insert into public.bookings (
        tenant_id, client_id, trainer_id, location_id, starts_at, ends_at, status, client_note, series_id
      )
      values (_tenant, _client, _trainer, _location, _start, _end, 'confirmed', nullif(btrim(coalesce(_note, '')), ''), _series)
      returning * into _b;

      perform public._apply_credit(
        _tenant, _client, -1, 'booking_deduct',
        _b.id, null, null, null, 'Weekly session booked by trainer',
        public.current_profile_id(), null
      );
      _balance := _balance - 1;
      _booked := _booked || _start;
    end if;

    _week := _week + 1;
  end loop;

  -- Nothing booked is an error, not an empty series: the series row goes with the rollback.
  if coalesce(array_length(_booked, 1), 0) = 0 then
    if _reason = 'credits' and jsonb_array_length(_skipped) = 0 then
      raise exception 'insufficient credits';
    end if;
    raise exception 'no week could be booked';
  end if;

  return query select _series, _booked, _skipped, _reason;
end;
$$;

-- Stop a series: every session in it that has not happened yet is cancelled, through
-- cancel_booking, so each credit comes back exactly as a trainer's cancel returns it. What has
-- happened — completed, no-shows, past sessions — is left as it is.
create function public.stop_booking_series(_series uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _s public.booking_series;
  _b record;
  _n integer := 0;
begin
  select * into _s from public.booking_series where id = _series for update;
  if _s.id is null then
    raise exception 'series not found';
  end if;
  if not public.has_tenant_role(_s.tenant_id, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;
  if _s.stopped_at is not null then
    raise exception 'already stopped';
  end if;

  for _b in
    select b.id from public.bookings b
    where b.series_id = _s.id
      and b.status in ('requested', 'confirmed')
      and b.starts_at > now()
    order by b.starts_at
  loop
    perform public.cancel_booking(_b.id, 'Weekly sessions stopped');
    _n := _n + 1;
  end loop;

  update public.booking_series
    set stopped_at = now(), stopped_by = public.current_profile_id()
    where id = _s.id;

  return _n;
end;
$$;

revoke execute on function public.create_booking_series(uuid, uuid, uuid, uuid, date, time, integer, text, text, integer, date, text)
  from public, anon;
grant execute on function public.create_booking_series(uuid, uuid, uuid, uuid, date, time, integer, text, text, integer, date, text)
  to authenticated, service_role;
revoke execute on function public.stop_booking_series(uuid) from public, anon;
grant execute on function public.stop_booking_series(uuid) to authenticated, service_role;
