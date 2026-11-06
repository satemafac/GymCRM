-- A trainer can only book a client into a session that has not started yet.
--
-- The client's own request was given this rule in 20261027000001. The trainer's single booking
-- had the same hole: a past time went in 'confirmed', took a credit on the spot, and told the
-- client about a session that was already over. The weekly series has refused a past start
-- since 20261014000002; this is the same rule in the same words for the one-off booking.
--
-- Body as last defined in 20260909000001_trainer_booking.sql, plus the one check.
--
-- Written 2026-10-25 as 20261025000002; renumbered 2026-10-27, as 20261027000001 was.

create or replace function public.create_booking(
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
  if _starts_at <= now() then
    raise exception 'the session has to be in the future';
  end if;

  -- Same guard as request_booking: the client cannot hold two sessions at once.
  if exists (
    select 1 from public.bookings b
    where b.tenant_id = _tenant
      and b.client_id = _client
      and b.status in ('requested','confirmed')
      and tstzrange(b.starts_at, b.ends_at) && tstzrange(_starts_at, _ends_at)
  ) then
    raise exception 'that client already has a session at that time';
  end if;

  -- And a guard request_booking does NOT have, because it does not need one: a client's
  -- request passes under a human's eyes before it is confirmed, and the trainer declines
  -- anything that clashes with their own diary. Booking directly removes that check, so the
  -- database has to be the one that notices. Without this, the first thing the feature would
  -- do is let him double-book himself.
  if _trainer is not null and exists (
    select 1 from public.bookings b
    where b.tenant_id = _tenant
      and b.trainer_id = _trainer
      and b.status in ('requested','confirmed')
      and tstzrange(b.starts_at, b.ends_at) && tstzrange(_starts_at, _ends_at)
  ) then
    raise exception 'you already have a session at that time';
  end if;

  insert into public.bookings (
    tenant_id, client_id, trainer_id, location_id, starts_at, ends_at, status, client_note
  )
  values (_tenant, _client, _trainer, _location, _starts_at, _ends_at, 'confirmed', _note)
  returning * into _booking;

  -- Raises and rolls back the whole thing if the client has no credit left. A trainer
  -- booking someone with an empty balance should fail the same way the client's own request
  -- fails — going negative here would put the ledger and the roster out of step, and the
  -- roster is what he reads a balance off.
  perform public._apply_credit(
    _tenant, _client, -1, 'booking_deduct',
    _booking.id, null, null, null, 'Session booked by trainer',
    public.current_profile_id(), null
  );

  return _booking;
end;
$$;

-- create or replace keeps the existing grants; restated so this file stands on its own.
-- Default privileges are revoked in this project: name every role, service_role included.
revoke execute on function public.create_booking(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text)
  from public, anon;
grant execute on function public.create_booking(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text)
  to authenticated, service_role;
