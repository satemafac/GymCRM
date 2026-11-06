-- A client can only request a session that has not started yet.
--
-- request_booking checked the range and the clash but never the clock. Found 2026-10-25 on
-- the free-time form (a workspace with no availability set): a request for 2026-10-01 10:00
-- was accepted, stored as 'requested' and held a credit until someone noticed it. The slot
-- picker only offers future slots, but it posts to the same function, so a tab left open past
-- a slot's start, or a hand-made POST, reached the same hole. The weekly series already refuses
-- a start in the past (20261014000002); this is the same rule in the same words.
--
-- create_booking (the trainer's own single booking) is deliberately left alone here.
--
-- Body as last defined in 20260709000001_family_accounts.sql, plus the one check.
--
-- Written 2026-10-25 as 20261025000001; renumbered 2026-10-27 to land after 20261026000001,
-- already applied in production, so `supabase db push` applies it in order.

create or replace function public.request_booking(
  _tenant uuid,
  _location uuid,
  _trainer uuid,
  _starts_at timestamptz,
  _ends_at timestamptz,
  _note text default null,
  _client uuid default null
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  _booking public.bookings;
  _target uuid := coalesce(_client, public.current_profile_id());
begin
  if _target is null then raise exception 'not authenticated'; end if;
  -- You may only book for yourself or a dependent you manage.
  if not public.manages_client(_target) then
    raise exception 'not allowed';
  end if;
  if not exists (
    select 1 from public.tenant_members
    where tenant_id = _tenant and user_id = _target and status = 'active'
  ) then
    raise exception 'not a member of this tenant';
  end if;
  if _ends_at <= _starts_at then raise exception 'invalid time range'; end if;
  if _starts_at <= now() then
    raise exception 'the session has to be in the future';
  end if;
  if exists (
    select 1 from public.bookings b
    where b.tenant_id = _tenant
      and b.client_id = _target
      and b.status in ('requested','confirmed')
      and tstzrange(b.starts_at, b.ends_at) && tstzrange(_starts_at, _ends_at)
  ) then
    raise exception 'you already have a session at that time';
  end if;

  insert into public.bookings (tenant_id, client_id, trainer_id, location_id, starts_at, ends_at, status, client_note)
    values (_tenant, _target, _trainer, _location, _starts_at, _ends_at, 'requested', _note)
    returning * into _booking;

  perform public._apply_credit(
    _tenant, _target, -1, 'booking_deduct',
    _booking.id, null, null, null, 'Session booking request', public.current_profile_id(), null
  );

  return _booking;
end;
$$;

-- create or replace keeps the existing grants; restated so this file stands on its own.
-- Default privileges are revoked in this project: name every role, service_role included.
revoke execute on function public.request_booking(uuid, uuid, uuid, timestamptz, timestamptz, text, uuid) from public, anon;
grant execute on function public.request_booking(uuid, uuid, uuid, timestamptz, timestamptz, text, uuid) to authenticated, service_role;
