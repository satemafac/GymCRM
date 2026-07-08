-- Phase 1: scheduling + session-credit engine (the Acuity/Square replacement).
-- Adds locations/availability, packages/orders/subscriptions, bookings, and the
-- append-only credit ledger with an atomic balance counter + booking state machine.
--
-- Money-equivalent invariants (a session credit is something a client paid for):
--   * The credit_ledger is APPEND-ONLY (audit trail). Never UPDATE/DELETE a row.
--   * credit_balances is the authoritative fast counter; every mutation locks the
--     client's balance row (SELECT ... FOR UPDATE) and writes the ledger in the SAME
--     transaction, so concurrent booking requests can never double-spend a credit.
--   * All balance changes funnel through _apply_credit(); money tables (bookings,
--     credit_ledger, credit_balances, orders, subscriptions) have NO write RLS
--     policies, so the ONLY way to write them is a SECURITY DEFINER RPC. Reads are
--     RLS-gated normally.
--
-- Credit flow: a booking request HOLDS one credit (-1). Approval consumes nothing
-- extra. Decline / timely cancel / staff cancel RESTORE (+1). Late cancel and
-- no-show FORFEIT (a 0-amount ledger marker for the audit trail; the held credit
-- stays consumed). Completion consumes nothing extra (already held at request).

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.booking_status as enum (
  'requested', 'confirmed', 'cancelled', 'declined', 'completed', 'no_show'
);

create type public.credit_txn_type as enum (
  'purchase',            -- one-off package bought (Stripe Checkout)
  'subscription_grant',  -- recurring cycle granted a batch of sessions
  'booking_deduct',      -- a booking request held a credit
  'cancel_restore',      -- timely / staff cancellation restored the credit
  'decline_restore',     -- trainer declined a request, credit restored
  'late_cancel_forfeit', -- 0-amount marker: late cancellation forfeited the credit
  'no_show_forfeit',     -- 0-amount marker: no-show forfeited the credit
  'manual_adjust',       -- trainer manual +/- adjustment
  'import',              -- legacy balance imported (e.g. from Acuity)
  'expire',              -- credit expiry sweep
  'refund'               -- credit reversed on refund
);

create type public.product_kind as enum ('package', 'subscription');
create type public.subscription_status as enum ('active', 'past_due', 'canceled', 'paused');
create type public.payment_status as enum ('pending', 'paid', 'failed', 'refunded');

-- ---------------------------------------------------------------------------
-- locations: promoted from tenants.locations jsonb into real rows so calendars,
-- availability and bookings can reference them. (The jsonb column stays for now.)
-- ---------------------------------------------------------------------------
create table public.locations (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  name        text not null,
  slug        text not null,                    -- booking-link key within the tenant
  timezone    text not null default 'America/New_York',  -- IANA tz for slot math
  address     text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tenant_id, slug)
);

create index locations_tenant_idx on public.locations (tenant_id);

create trigger locations_set_updated_at
  before update on public.locations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- availability_rules: weekly recurring availability. location_id/trainer_id null
-- = applies tenant-wide / to any trainer. Slots are generated in app code from
-- these rules minus availability_blocks minus existing bookings.
-- ---------------------------------------------------------------------------
create table public.availability_rules (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  location_id   uuid references public.locations (id) on delete cascade,
  trainer_id    uuid references public.profiles (id) on delete cascade,
  weekday       smallint not null,               -- 0=Sunday .. 6=Saturday
  start_time    time not null,
  end_time      time not null,
  slot_minutes  integer not null default 60,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (weekday between 0 and 6),
  check (start_time < end_time),
  check (slot_minutes > 0)
);

create index availability_rules_tenant_idx on public.availability_rules (tenant_id);

create trigger availability_rules_set_updated_at
  before update on public.availability_rules
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- availability_blocks: one-off unavailable windows (time off, holidays) that
-- carve out of the recurring rules.
-- ---------------------------------------------------------------------------
create table public.availability_blocks (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  location_id  uuid references public.locations (id) on delete cascade,
  trainer_id   uuid references public.profiles (id) on delete cascade,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  reason       text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (starts_at < ends_at)
);

create index availability_blocks_tenant_time_idx on public.availability_blocks (tenant_id, starts_at);

create trigger availability_blocks_set_updated_at
  before update on public.availability_blocks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- packages: sellable products. kind='package' -> one-off session pack;
-- kind='subscription' -> recurring, granting session_count credits per interval.
-- ---------------------------------------------------------------------------
create table public.packages (
  id                    uuid primary key default gen_random_uuid(),
  tenant_id             uuid not null references public.tenants (id) on delete cascade,
  name                  text not null,
  description           text,
  kind                  public.product_kind not null default 'package',
  session_count         integer not null,                 -- credits granted per purchase/cycle
  price_cents           integer not null,
  currency              text not null default 'usd',
  interval              text,                              -- 'week' | 'month' for subscriptions
  credit_validity_days  integer,                           -- credits expire N days after grant; null = never
  stripe_product_id     text,
  stripe_price_id       text,
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (session_count >= 0),
  check (price_cents >= 0)
);

create index packages_tenant_idx on public.packages (tenant_id);

create trigger packages_set_updated_at
  before update on public.packages
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- orders: a one-off purchase (Stripe Checkout session). Credits are granted by
-- the webhook via grant_credits() once payment is confirmed.
-- ---------------------------------------------------------------------------
create table public.orders (
  id                          uuid primary key default gen_random_uuid(),
  tenant_id                   uuid not null references public.tenants (id) on delete cascade,
  client_id                   uuid not null references public.profiles (id) on delete cascade,
  package_id                  uuid references public.packages (id) on delete set null,
  session_count               integer not null default 0,
  amount_cents                integer,
  currency                    text not null default 'usd',
  status                      public.payment_status not null default 'pending',
  stripe_checkout_session_id  text,
  stripe_payment_intent_id    text,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

create index orders_tenant_idx on public.orders (tenant_id);
create index orders_client_idx on public.orders (client_id);

create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- subscriptions: recurring plan mirrored from Stripe. Each billing cycle the
-- webhook grants sessions_per_cycle credits via grant_credits().
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid not null references public.tenants (id) on delete cascade,
  client_id               uuid not null references public.profiles (id) on delete cascade,
  package_id              uuid references public.packages (id) on delete set null,
  sessions_per_cycle      integer not null default 0,
  status                  public.subscription_status not null default 'active',
  stripe_subscription_id  text unique,
  stripe_customer_id      text,
  current_period_end      timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index subscriptions_tenant_idx on public.subscriptions (tenant_id);
create index subscriptions_client_idx on public.subscriptions (client_id);

create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- bookings: an appointment. Lifecycle is driven only by the RPCs below.
-- ---------------------------------------------------------------------------
create table public.bookings (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  client_id     uuid not null references public.profiles (id) on delete cascade,
  trainer_id    uuid references public.profiles (id) on delete set null,
  location_id   uuid references public.locations (id) on delete set null,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  status        public.booking_status not null default 'requested',
  client_note   text,
  decline_reason text,
  cancel_reason text,
  cancelled_at  timestamptz,
  cancelled_by  uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index bookings_tenant_status_idx on public.bookings (tenant_id, status);
create index bookings_client_idx        on public.bookings (client_id);
create index bookings_trainer_time_idx  on public.bookings (trainer_id, starts_at);

create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- credit_balances: authoritative per-client counter. One row per (tenant, client).
-- Mutated only inside _apply_credit() under a row lock. NOT written directly.
-- ---------------------------------------------------------------------------
create table public.credit_balances (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  client_id   uuid not null references public.profiles (id) on delete cascade,
  balance     integer not null default 0,
  updated_at  timestamptz not null default now(),
  unique (tenant_id, client_id)
);

create index credit_balances_tenant_idx on public.credit_balances (tenant_id);

-- ---------------------------------------------------------------------------
-- credit_ledger: APPEND-ONLY audit trail. amount>0 grants, amount<0 consumes,
-- amount=0 is a forfeit/marker. balance_after snapshots the counter post-write.
-- ---------------------------------------------------------------------------
create table public.credit_ledger (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  client_id       uuid not null references public.profiles (id) on delete cascade,
  amount          integer not null,
  type            public.credit_txn_type not null,
  balance_after   integer not null,
  booking_id      uuid references public.bookings (id) on delete set null,
  order_id        uuid references public.orders (id) on delete set null,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  package_id      uuid references public.packages (id) on delete set null,
  note            text,
  created_by      uuid references public.profiles (id) on delete set null,
  expires_at      timestamptz,
  created_at      timestamptz not null default now()
);

create index credit_ledger_client_idx  on public.credit_ledger (tenant_id, client_id, created_at desc);
create index credit_ledger_booking_idx on public.credit_ledger (booking_id);

-- ===========================================================================
-- Credit engine — SECURITY DEFINER RPCs. The financial core.
-- ===========================================================================

-- Internal: apply a signed delta to a client's balance atomically and append a
-- ledger row. Locks the balance row FOR UPDATE so concurrent callers serialize.
-- Not exposed to API roles (see revokes) — reachable only from the RPCs below.
create or replace function public._apply_credit(
  _tenant uuid,
  _client uuid,
  _amount integer,
  _type public.credit_txn_type,
  _booking uuid,
  _order uuid,
  _subscription uuid,
  _package uuid,
  _note text,
  _created_by uuid,
  _expires_at timestamptz
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _balance integer;
begin
  -- Ensure a balance row exists, then lock it so the read-modify-write is atomic.
  insert into public.credit_balances (tenant_id, client_id, balance)
    values (_tenant, _client, 0)
    on conflict (tenant_id, client_id) do nothing;

  select balance into _balance
    from public.credit_balances
    where tenant_id = _tenant and client_id = _client
    for update;

  _balance := _balance + _amount;
  if _balance < 0 then
    raise exception 'insufficient credits' using errcode = 'check_violation';
  end if;

  update public.credit_balances
    set balance = _balance, updated_at = now()
    where tenant_id = _tenant and client_id = _client;

  insert into public.credit_ledger
    (tenant_id, client_id, amount, type, balance_after,
     booking_id, order_id, subscription_id, package_id, note, created_by, expires_at)
  values
    (_tenant, _client, _amount, _type, _balance,
     _booking, _order, _subscription, _package, _note, _created_by, _expires_at);

  return _balance;
end;
$$;

-- Grant credits into a client's balance. Called by the Stripe webhook (service_role,
-- auth.uid() null) on purchase/subscription, and usable for imports. Non-negative only.
create or replace function public.grant_credits(
  _tenant uuid,
  _client uuid,
  _amount integer,
  _type public.credit_txn_type default 'purchase',
  _note text default null,
  _order uuid default null,
  _subscription uuid default null,
  _package uuid default null,
  _expires_at timestamptz default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if _amount < 0 then
    raise exception 'grant_credits amount must be non-negative';
  end if;
  -- A logged-in caller must be staff of the tenant. A null uid means service_role
  -- (the webhook) — anon is revoked from executing this function entirely.
  if auth.uid() is not null
     and not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;
  return public._apply_credit(
    _tenant, _client, _amount, _type,
    null, _order, _subscription, _package, _note, auth.uid(), _expires_at
  );
end;
$$;

-- Trainer manual adjustment (+/-). Staff only. Use for corrections and Acuity imports.
create or replace function public.adjust_credits(
  _tenant uuid,
  _client uuid,
  _amount integer,
  _note text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;
  return public._apply_credit(
    _tenant, _client, _amount, 'manual_adjust',
    null, null, null, null, _note, auth.uid(), null
  );
end;
$$;

-- Client requests a session: validates membership + slot, holds one credit, and
-- creates the booking (status 'requested'). Insufficient credits aborts the whole tx.
create or replace function public.request_booking(
  _tenant uuid,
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
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not exists (
    select 1 from public.tenant_members
    where tenant_id = _tenant and user_id = auth.uid() and status = 'active'
  ) then
    raise exception 'not a member of this tenant';
  end if;
  if _ends_at <= _starts_at then
    raise exception 'invalid time range';
  end if;
  -- The requesting client can't already hold a session overlapping this window.
  if exists (
    select 1 from public.bookings b
    where b.tenant_id = _tenant
      and b.client_id = auth.uid()
      and b.status in ('requested','confirmed')
      and tstzrange(b.starts_at, b.ends_at) && tstzrange(_starts_at, _ends_at)
  ) then
    raise exception 'you already have a session at that time';
  end if;

  insert into public.bookings (tenant_id, client_id, trainer_id, location_id, starts_at, ends_at, status, client_note)
    values (_tenant, auth.uid(), _trainer, _location, _starts_at, _ends_at, 'requested', _note)
    returning * into _booking;

  -- Hold one credit against the new booking. Raises + rolls back if balance is 0.
  perform public._apply_credit(
    _tenant, auth.uid(), -1, 'booking_deduct',
    _booking.id, null, null, null, 'Session booking request', auth.uid(), null
  );

  return _booking;
end;
$$;

-- Shared guard: fetch a booking a staff member of its tenant may act on, locked.
create or replace function public._staff_booking(_booking uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  _b public.bookings;
begin
  select * into _b from public.bookings where id = _booking for update;
  if _b.id is null then
    raise exception 'booking not found';
  end if;
  if not public.has_tenant_role(_b.tenant_id, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;
  return _b;
end;
$$;

-- Trainer approves a pending request.
create or replace function public.approve_booking(_booking uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  _b public.bookings;
begin
  _b := public._staff_booking(_booking);
  if _b.status <> 'requested' then
    raise exception 'cannot approve a % booking', _b.status;
  end if;
  update public.bookings set status = 'confirmed' where id = _b.id returning * into _b;
  return _b;
end;
$$;

-- Trainer declines a pending request; the held credit is restored.
create or replace function public.decline_booking(_booking uuid, _reason text default null)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  _b public.bookings;
begin
  _b := public._staff_booking(_booking);
  if _b.status <> 'requested' then
    raise exception 'cannot decline a % booking', _b.status;
  end if;
  update public.bookings
    set status = 'declined', decline_reason = _reason
    where id = _b.id returning * into _b;
  perform public._apply_credit(
    _b.tenant_id, _b.client_id, 1, 'decline_restore',
    _b.id, null, null, null, 'Request declined — credit restored', auth.uid(), null
  );
  return _b;
end;
$$;

-- Cancel a requested/confirmed booking. Staff cancellations always restore the
-- credit. Client cancellations restore only if before the tenant's cancellation
-- window; otherwise the credit is forfeited (0-amount ledger marker).
create or replace function public.cancel_booking(_booking uuid, _reason text default null)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  _b public.bookings;
  _is_staff boolean;
  _window_hours integer;
  _timely boolean;
begin
  select * into _b from public.bookings where id = _booking for update;
  if _b.id is null then
    raise exception 'booking not found';
  end if;

  _is_staff := public.has_tenant_role(_b.tenant_id, array['owner','trainer','admin']::public.app_role[]);
  if not (_is_staff or _b.client_id = auth.uid()) then
    raise exception 'not allowed';
  end if;
  if _b.status not in ('requested','confirmed') then
    raise exception 'cannot cancel a % booking', _b.status;
  end if;

  select coalesce((t.policies ->> 'cancellation_window_hours')::integer, 24)
    into _window_hours
    from public.tenants t where t.id = _b.tenant_id;

  -- Staff-initiated cancellations never penalize the client.
  _timely := _is_staff or (now() <= _b.starts_at - make_interval(hours => _window_hours));

  update public.bookings
    set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = _reason
    where id = _b.id returning * into _b;

  if _timely then
    perform public._apply_credit(
      _b.tenant_id, _b.client_id, 1, 'cancel_restore',
      _b.id, null, null, null, 'Cancelled in time — credit restored', auth.uid(), null
    );
  else
    perform public._apply_credit(
      _b.tenant_id, _b.client_id, 0, 'late_cancel_forfeit',
      _b.id, null, null, null, 'Late cancellation — credit forfeited', auth.uid(), null
    );
  end if;

  return _b;
end;
$$;

-- Trainer marks a confirmed booking as a no-show; the credit is forfeited.
create or replace function public.mark_no_show(_booking uuid)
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
    raise exception 'cannot no-show a % booking', _b.status;
  end if;
  update public.bookings set status = 'no_show' where id = _b.id returning * into _b;
  perform public._apply_credit(
    _b.tenant_id, _b.client_id, 0, 'no_show_forfeit',
    _b.id, null, null, null, 'No-show — credit forfeited', auth.uid(), null
  );
  return _b;
end;
$$;

-- Trainer marks a confirmed booking complete. The credit was already consumed at
-- request time, so this is a pure status transition.
create or replace function public.complete_booking(_booking uuid)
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
    raise exception 'cannot complete a % booking', _b.status;
  end if;
  update public.bookings set status = 'completed' where id = _b.id returning * into _b;
  return _b;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.locations           enable row level security;
alter table public.availability_rules  enable row level security;
alter table public.availability_blocks enable row level security;
alter table public.packages            enable row level security;
alter table public.orders              enable row level security;
alter table public.subscriptions       enable row level security;
alter table public.bookings            enable row level security;
alter table public.credit_balances     enable row level security;
alter table public.credit_ledger       enable row level security;

-- Directly-managed config tables: members read, staff write.
create policy locations_select on public.locations for select to authenticated
  using (public.is_tenant_member(tenant_id));
create policy locations_manage on public.locations for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy availability_rules_select on public.availability_rules for select to authenticated
  using (public.is_tenant_member(tenant_id));
create policy availability_rules_manage on public.availability_rules for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy availability_blocks_select on public.availability_blocks for select to authenticated
  using (public.is_tenant_member(tenant_id));
create policy availability_blocks_manage on public.availability_blocks for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy packages_select on public.packages for select to authenticated
  using (public.is_tenant_member(tenant_id));
create policy packages_manage on public.packages for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- Money tables: SELECT only (writes go exclusively through the SECURITY DEFINER
-- RPCs above; the Stripe webhook uses the service_role key which bypasses RLS).
-- A client sees their own rows; staff see the whole tenant.
create policy orders_select on public.orders for select to authenticated
  using (client_id = auth.uid()
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (client_id = auth.uid()
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy bookings_select on public.bookings for select to authenticated
  using (client_id = auth.uid()
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy credit_balances_select on public.credit_balances for select to authenticated
  using (client_id = auth.uid()
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy credit_ledger_select on public.credit_ledger for select to authenticated
  using (client_id = auth.uid()
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- ---------------------------------------------------------------------------
-- Privileges. RLS is the real gate for `authenticated`. `service_role` bypasses
-- RLS (used by the Stripe webhook). Lock the credit RPCs to the roles that need
-- them and keep the internal helpers un-callable from the API (mirrors the
-- Phase 0 hardening: no PUBLIC execute).
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on
  public.locations, public.availability_rules, public.availability_blocks,
  public.packages, public.orders, public.subscriptions, public.bookings,
  public.credit_balances, public.credit_ledger
  to authenticated, service_role;

-- Internal helpers: reachable only from other SECURITY DEFINER functions.
revoke execute on function public._apply_credit(uuid, uuid, integer, public.credit_txn_type, uuid, uuid, uuid, uuid, text, uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public._staff_booking(uuid) from public, anon, authenticated;

-- Public-execute default off on the new RPCs; grant only where appropriate.
revoke execute on function public.grant_credits(uuid, uuid, integer, public.credit_txn_type, text, uuid, uuid, uuid, timestamptz) from public, anon;
grant  execute on function public.grant_credits(uuid, uuid, integer, public.credit_txn_type, text, uuid, uuid, uuid, timestamptz) to authenticated, service_role;

revoke execute on function public.adjust_credits(uuid, uuid, integer, text) from public, anon;
grant  execute on function public.adjust_credits(uuid, uuid, integer, text) to authenticated, service_role;

revoke execute on function public.request_booking(uuid, uuid, uuid, timestamptz, timestamptz, text) from public, anon;
grant  execute on function public.request_booking(uuid, uuid, uuid, timestamptz, timestamptz, text) to authenticated, service_role;

revoke execute on function public.approve_booking(uuid) from public, anon;
grant  execute on function public.approve_booking(uuid) to authenticated, service_role;

revoke execute on function public.decline_booking(uuid, text) from public, anon;
grant  execute on function public.decline_booking(uuid, text) to authenticated, service_role;

revoke execute on function public.cancel_booking(uuid, text) from public, anon;
grant  execute on function public.cancel_booking(uuid, text) to authenticated, service_role;

revoke execute on function public.mark_no_show(uuid) from public, anon;
grant  execute on function public.mark_no_show(uuid) to authenticated, service_role;

revoke execute on function public.complete_booking(uuid) from public, anon;
grant  execute on function public.complete_booking(uuid) to authenticated, service_role;
