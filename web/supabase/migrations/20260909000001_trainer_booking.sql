-- Trainer-side scheduling — the trainer books a client in directly.
--
-- Until now every path in booking.ts acted on a booking a CLIENT created: request, approve,
-- decline, cancel, no-show, complete. The roadmap claimed "trainer-created bookings skip
-- approval" since Phase 1; that path was never built. Terrence found the hole on the
-- 2026-09-07 call by asking what happens to a balance of 10 if he schedules three himself —
-- "I don't think we have the feature in there where you can schedule them… we definitely
-- gotta add that."
--
-- Deliberately a sibling of request_booking rather than a flag on it. The two differ in who
-- may call them, whose consent is implied, and what status they land in; folding both into
-- one function would mean a `if staff then … else …` down the middle of the financial core.

alter type public.notification_type add value if not exists 'booking_created';

-- Staff books a client in. Lands 'confirmed' — the trainer IS the approver, so an approval
-- step would be them approving themselves. The credit comes off here, in the same
-- transaction as the insert, exactly as it does when a client requests: the balance drops
-- when the session is put in the calendar, not when it is attended.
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

-- Default privileges are revoked in this project, so a new function is unreachable until
-- granted — service_role included (20260822000002 is the migration that learned this the
-- hard way, by silently leaving the Stripe webhook unable to call two new RPCs).
revoke execute on function public.create_booking(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text)
  from public, anon;
grant execute on function public.create_booking(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text)
  to authenticated, service_role;
