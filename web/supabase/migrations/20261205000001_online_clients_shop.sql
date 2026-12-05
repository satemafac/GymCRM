-- His answers of 2026-12-02 (email), questions 3 and 4 of 2026-11-30:
--
--   3. "They should only be able to request or book sessions if they are labeled as in-person or
--      hybrid clients." An online client has no sessions (O29); now they cannot ask for one either.
--   4. "Online clients only see online packages, while in-person and hybrid clients only see
--      packages corresponding to their client type."
--
-- A client with no type yet keeps everything, as they have since client types began
-- (20260822000003): every client predating types has none, and failing closed would take the
-- booking form and the shop away from people who use them today.

-- ---------------------------------------------------------------------------
-- 1. Who has sessions: everyone but an online client. Mirrors hasSessions (lib/client-type.ts).
-- ---------------------------------------------------------------------------
create function public.has_sessions(_client uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.client_type is distinct from 'virtual'::public.client_type
       from public.profiles p where p.id = _client),
    true
  );
$$;
revoke execute on function public.has_sessions(uuid) from public, anon;
grant execute on function public.has_sessions(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. A client's request for a session: refused for an online client.
--    20261027000001's function, with the one check added after the membership check. The trainer
--    booking a client in (create_booking) is unchanged: whether to see an online client in person
--    is his call, and it is paid for with a credit like any other.
-- ---------------------------------------------------------------------------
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
  -- Online clients train in the app, not in sessions (his email of 2026-12-02).
  if not public.has_sessions(_target) then
    raise exception 'online clients do not book sessions';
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
revoke execute on function public.request_booking(uuid, uuid, uuid, timestamptz, timestamptz, text, uuid) from public, anon;
grant execute on function public.request_booking(uuid, uuid, uuid, timestamptz, timestamptz, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Which clients a package is for, in the shop.
--    Null (every package so far) follows its sessions: none is online coaching, for online
--    clients; any is for in-person and hybrid clients. A list says exactly who, so a package can
--    be for hybrid clients alone. The rule is lib/package-audience.ts, read by the shop and by
--    the checkout's gate (purchasablePackage); an offer to one client (O22) is outside it.
-- ---------------------------------------------------------------------------
alter table public.packages
  add column shown_to public.client_type[]
  constraint packages_shown_to_check
    check (shown_to is null or (cardinality(shown_to) between 1 and 3 and array_position(shown_to, null) is null));

comment on column public.packages.shown_to is
  'The client types that see it in the shop. Null: by its sessions (none: online clients; some: '
  'in-person and hybrid). A client with no type sees every package. An offer reaches its client '
  'whatever this says.';
