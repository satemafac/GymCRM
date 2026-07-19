-- Family / sub-accounts: decouple a CLIENT (athlete) from a LOGIN (auth user).
--
-- Before: profiles.id WAS auth.users.id, so every client needed their own login and
-- every policy asked `client_id = auth.uid()`. That makes a parent-managed child
-- impossible, and would force a profile-id change (breaking bookings + credit history)
-- if a dependent later got their own login.
--
-- After: profiles.id is a stable standalone uuid. `auth_user_id` (nullable) links a
-- profile to a login; `managed_by` points a dependent at their guardian. Attaching a
-- login later is just setting auth_user_id — the profile id never moves, so bookings,
-- orders and the credit ledger stay intact.
--
-- Existing rows are backfilled with auth_user_id = id, so current_profile_id() returns
-- exactly auth.uid() for everyone who exists today: behaviour is unchanged.

-- ---------------------------------------------------------------------------
-- 1. Identity columns
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists auth_user_id uuid,
  add column if not exists managed_by uuid;

-- Dependents have no auth user to borrow an id from, so profiles now mint their own.
-- (The signup trigger still passes the auth id explicitly, keeping existing ids stable.)
alter table public.profiles alter column id set default gen_random_uuid();

update public.profiles set auth_user_id = id where auth_user_id is null;

-- profiles.id no longer has to be an auth user; the login link moves to auth_user_id.
-- Dropping the auth cascade is deliberate: removing a login must NOT delete an
-- athlete's booking/credit history.
alter table public.profiles drop constraint if exists profiles_id_fkey;

alter table public.profiles
  add constraint profiles_auth_user_id_fkey
    foreign key (auth_user_id) references auth.users (id) on delete set null,
  add constraint profiles_auth_user_id_key unique (auth_user_id),
  add constraint profiles_managed_by_fkey
    foreign key (managed_by) references public.profiles (id) on delete set null,
  add constraint profiles_not_self_managed check (managed_by is null or managed_by <> id);

create index if not exists profiles_managed_by_idx on public.profiles (managed_by);

-- Signup keeps using the auth id as the profile id (stable for everyone today).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, auth_user_id, email, full_name, phone)
  values (
    new.id,
    new.id,
    new.email,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'phone'
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Identity helpers
-- ---------------------------------------------------------------------------

-- The caller's own profile id (equals auth.uid() for every pre-existing account).
create or replace function public.current_profile_id()
returns uuid
language sql
security definer
set search_path = ''
stable
as $$
  select p.id from public.profiles p where p.auth_user_id = auth.uid() limit 1;
$$;

-- May the caller act as this client? True when they ARE the client, or they are the
-- client's guardian. This is the single gate that replaces `client_id = auth.uid()`.
create or replace function public.manages_client(_client uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = _client
      and (
        p.auth_user_id = auth.uid()
        or (p.managed_by is not null and p.managed_by = public.current_profile_id())
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- 3. Membership helpers now resolve the caller's PROFILE, not the raw auth id
-- ---------------------------------------------------------------------------
create or replace function public.is_tenant_member(_tenant uuid)
returns boolean language sql security definer set search_path = '' stable as $$
  select exists (
    select 1 from public.tenant_members
    where tenant_id = _tenant
      and user_id = public.current_profile_id()
      and status = 'active'
  );
$$;

create or replace function public.has_tenant_role(_tenant uuid, _roles public.app_role[])
returns boolean language sql security definer set search_path = '' stable as $$
  select exists (
    select 1 from public.tenant_members
    where tenant_id = _tenant
      and user_id = public.current_profile_id()
      and status = 'active'
      and role = any(_roles)
  );
$$;

create or replace function public.shares_tenant_with(_other_user uuid)
returns boolean language sql security definer set search_path = '' stable as $$
  select exists (
    select 1
    from public.tenant_members me
    join public.tenant_members them on them.tenant_id = me.tenant_id
    where me.user_id = public.current_profile_id()
      and me.status = 'active'
      and them.user_id = _other_user
      and them.status = 'active'
  );
$$;

-- ---------------------------------------------------------------------------
-- 4. Profile policies: self, guardians over dependents, and tenant-mates
-- ---------------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (
    auth_user_id = auth.uid()
    or managed_by = public.current_profile_id()
    or public.shares_tenant_with(id)
  );

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (auth_user_id = auth.uid() or managed_by = public.current_profile_id())
  with check (auth_user_id = auth.uid() or managed_by = public.current_profile_id());

drop policy if exists profiles_update_by_coach on public.profiles;
create policy profiles_update_by_coach on public.profiles for update to authenticated
  using (
    id <> public.current_profile_id()
    and exists (
      select 1
      from public.tenant_members me
      join public.tenant_members them on them.tenant_id = me.tenant_id
      where me.user_id = public.current_profile_id() and me.status = 'active'
        and me.role in ('owner','trainer','admin')
        and them.user_id = public.profiles.id and them.status = 'active'
    )
  );

-- A guardian creates dependent profiles (login-less athletes they manage).
drop policy if exists profiles_insert_dependent on public.profiles;
create policy profiles_insert_dependent on public.profiles for insert to authenticated
  with check (auth_user_id is null and managed_by = public.current_profile_id());

-- ---------------------------------------------------------------------------
-- 5. Money-table policies: "you are the client" becomes "you manage the client"
-- ---------------------------------------------------------------------------
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

drop policy if exists bookings_select on public.bookings;
create policy bookings_select on public.bookings for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

drop policy if exists credit_balances_select on public.credit_balances;
create policy credit_balances_select on public.credit_balances for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

drop policy if exists credit_ledger_select on public.credit_ledger;
create policy credit_ledger_select on public.credit_ledger for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- ---------------------------------------------------------------------------
-- 6. Tenant bootstrap RPCs use the caller's profile id
-- ---------------------------------------------------------------------------
create or replace function public.create_tenant(_name text, _slug text, _branding jsonb default '{"theme":"dark"}'::jsonb)
returns public.tenants language plpgsql security definer set search_path = '' as $$
declare
  _tenant public.tenants;
  _me uuid := public.current_profile_id();
begin
  if _me is null then raise exception 'not authenticated'; end if;
  insert into public.tenants (name, slug, branding)
  values (_name, _slug, coalesce(_branding, '{"theme":"dark"}'::jsonb))
  returning * into _tenant;
  insert into public.tenant_members (tenant_id, user_id, role, status)
  values (_tenant.id, _me, 'owner', 'active');
  return _tenant;
end;
$$;

create or replace function public.accept_invitation(_token uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  _inv public.invitations;
  _me uuid := public.current_profile_id();
begin
  if _me is null then raise exception 'not authenticated'; end if;
  select * into _inv from public.invitations where token = _token for update;
  if _inv.id is null then raise exception 'invitation not found'; end if;
  if _inv.status <> 'pending' then raise exception 'invitation is %', _inv.status; end if;
  if _inv.expires_at < now() then
    update public.invitations set status = 'expired' where id = _inv.id;
    raise exception 'invitation expired';
  end if;
  insert into public.tenant_members (tenant_id, user_id, role, status)
  values (_inv.tenant_id, _me, _inv.role, 'active')
  on conflict (tenant_id, user_id) do update set status = 'active';
  update public.invitations set status = 'accepted', accepted_at = now() where id = _inv.id;
  return _inv.tenant_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Booking RPCs: act for yourself OR a dependent you manage
-- ---------------------------------------------------------------------------
drop function if exists public.request_booking(uuid, uuid, uuid, timestamptz, timestamptz, text);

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

-- Cancel: staff, the client themselves, or the client's guardian.
create or replace function public.cancel_booking(_booking uuid, _reason text default null)
returns public.bookings language plpgsql security definer set search_path = '' as $$
declare
  _b public.bookings;
  _is_staff boolean;
  _window_hours integer;
  _timely boolean;
begin
  select * into _b from public.bookings where id = _booking for update;
  if _b.id is null then raise exception 'booking not found'; end if;

  _is_staff := public.has_tenant_role(_b.tenant_id, array['owner','trainer','admin']::public.app_role[]);
  if not (_is_staff or public.manages_client(_b.client_id)) then
    raise exception 'not allowed';
  end if;
  if _b.status not in ('requested','confirmed') then
    raise exception 'cannot cancel a % booking', _b.status;
  end if;

  select coalesce((t.policies ->> 'cancellation_window_hours')::integer, 24)
    into _window_hours from public.tenants t where t.id = _b.tenant_id;
  _timely := _is_staff or (now() <= _b.starts_at - make_interval(hours => _window_hours));

  update public.bookings
    set status = 'cancelled', cancelled_at = now(),
        cancelled_by = public.current_profile_id(), cancel_reason = _reason
    where id = _b.id returning * into _b;

  if _timely then
    perform public._apply_credit(_b.tenant_id, _b.client_id, 1, 'cancel_restore',
      _b.id, null, null, null, 'Cancelled in time — credit restored', public.current_profile_id(), null);
  else
    perform public._apply_credit(_b.tenant_id, _b.client_id, 0, 'late_cancel_forfeit',
      _b.id, null, null, null, 'Late cancellation — credit forfeited', public.current_profile_id(), null);
  end if;

  return _b;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Grants (mirror the existing hardening: no PUBLIC execute)
-- ---------------------------------------------------------------------------
revoke execute on function public.current_profile_id() from public, anon;
grant execute on function public.current_profile_id() to authenticated, service_role;
revoke execute on function public.manages_client(uuid) from public, anon;
grant execute on function public.manages_client(uuid) to authenticated, service_role;

revoke execute on function public.request_booking(uuid, uuid, uuid, timestamptz, timestamptz, text, uuid) from public, anon;
grant execute on function public.request_booking(uuid, uuid, uuid, timestamptz, timestamptz, text, uuid) to authenticated, service_role;
