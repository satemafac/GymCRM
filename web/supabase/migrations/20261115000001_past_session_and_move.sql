-- Editing the past on the calendar (O24 b and c — his call of 2026-11-07: "it doesn't let me do
-- anything from the past, even like from 15 minutes ago").
--
-- (a), taking out a session that didn't happen, needed no SQL: cancel_booking always returned the
-- credit on a staff cancel. These two do:
--
--   record_past_session — a session that happened but was never booked: written as COMPLETED and
--     paid for like any booking, one credit. create_booking stays future-only (nobody BOOKS the
--     past; a client's request never could), so this is its own door, staff-only, for the last
--     90 days — far enough back for a forgotten week, not so far that a wrong year books into 2025.
--
--   move_booking — a confirmed session to another time, before or after it starts (a session held
--     at 11 instead of 10 is moved, then completed). The credit does not change: it is the same
--     session. A move is news, so the session reminder is re-armed (reminder_sent_at cleared);
--     updated_at moves with it, which the reminder claim already reads as "confirmed at", so a
--     session moved to within half a day gets the move notice and no separate reminder.
--
-- Both keep create_booking's two clash guards — the client in one session at a time, the trainer
-- too — and count completed and no-show sessions as well, because a session that happened is as
-- much in the way as one that will.

alter type public.notification_type add value if not exists 'session_recorded';
alter type public.notification_type add value if not exists 'booking_moved';

create function public.record_past_session(
  _tenant uuid,
  _client uuid,
  _location uuid,
  _trainer uuid,
  _starts_at timestamptz,
  _ends_at timestamptz,
  _note text default null
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  _booking public.bookings;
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
  if _ends_at <= _starts_at then
    raise exception 'invalid time range';
  end if;
  if _starts_at > now() then
    raise exception 'that time has not come yet: book it instead';
  end if;
  if _starts_at < now() - interval '90 days' then
    raise exception 'only sessions from the last 90 days can be logged';
  end if;

  if exists (
    select 1 from public.bookings b
    where b.tenant_id = _tenant
      and b.client_id = _client
      and b.status in ('requested','confirmed','completed','no_show')
      and tstzrange(b.starts_at, b.ends_at) && tstzrange(_starts_at, _ends_at)
  ) then
    raise exception 'that client already has a session at that time';
  end if;
  if _trainer is not null and exists (
    select 1 from public.bookings b
    where b.tenant_id = _tenant
      and b.trainer_id = _trainer
      and b.status in ('requested','confirmed','completed','no_show')
      and tstzrange(b.starts_at, b.ends_at) && tstzrange(_starts_at, _ends_at)
  ) then
    raise exception 'you already have a session at that time';
  end if;

  insert into public.bookings (
    tenant_id, client_id, trainer_id, location_id, starts_at, ends_at, status, client_note
  )
  values (_tenant, _client, _trainer, _location, _starts_at, _ends_at, 'completed', _note)
  returning * into _booking;

  -- Paid for like any booking, and refused the same way when they have no credit left.
  perform public._apply_credit(
    _tenant, _client, -1, 'booking_deduct',
    _booking.id, null, null, null, 'Past session logged by trainer',
    public.current_profile_id(), null
  );

  return _booking;
end;
$$;

revoke execute on function public.record_past_session(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.record_past_session(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text) to authenticated, service_role;

create function public.move_booking(_booking uuid, _starts_at timestamptz, _ends_at timestamptz)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  _b public.bookings;
begin
  _b := public._staff_booking(_booking);
  if _b.status <> 'confirmed' then
    raise exception 'cannot move a % booking', _b.status;
  end if;
  if _ends_at <= _starts_at then
    raise exception 'invalid time range';
  end if;
  if _starts_at < now() - interval '90 days' then
    raise exception 'a session can only be moved within the last 90 days';
  end if;

  if exists (
    select 1 from public.bookings b
    where b.tenant_id = _b.tenant_id
      and b.client_id = _b.client_id
      and b.id <> _b.id
      and b.status in ('requested','confirmed','completed','no_show')
      and tstzrange(b.starts_at, b.ends_at) && tstzrange(_starts_at, _ends_at)
  ) then
    raise exception 'that client already has a session at that time';
  end if;
  if _b.trainer_id is not null and exists (
    select 1 from public.bookings b
    where b.tenant_id = _b.tenant_id
      and b.trainer_id = _b.trainer_id
      and b.id <> _b.id
      and b.status in ('requested','confirmed','completed','no_show')
      and tstzrange(b.starts_at, b.ends_at) && tstzrange(_starts_at, _ends_at)
  ) then
    raise exception 'you already have a session at that time';
  end if;

  update public.bookings
     set starts_at = _starts_at,
         ends_at = _ends_at,
         reminder_sent_at = null
   where id = _b.id
  returning * into _b;
  return _b;
end;
$$;

revoke execute on function public.move_booking(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.move_booking(uuid, timestamptz, timestamptz) to authenticated, service_role;
