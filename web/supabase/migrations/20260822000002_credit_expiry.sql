-- Credits expire 90 days after purchase — unless you're on an active subscription.
--
-- The rails for this have existed since Phase 1 and have never been driven. packages
-- .credit_validity_days is written by the package action but no form renders it and nothing
-- selects it; credit_ledger.expires_at exists; grant_credits already takes an _expires_at;
-- credit_txn_type already has 'expire'. What was missing was anything that SET a deadline,
-- anything that ENFORCED one, and a definition of what "expired" means for a client who is
-- mid-subscription. renewal-data.ts has been reading expiring credits this whole time and
-- says so in a comment: "grant_credits accepts an expiry but nothing sets one today".
--
-- ONE DEADLINE PER CLIENT, not per batch. PRD §60 specified "batches with optional expiry,
-- deduct-soonest-expiring-first", but that was never built: credit_balances.balance is a
-- scalar and _apply_credit does flat arithmetic, so there is no batch identity to sort by.
-- Per-client is also what the trainer actually described, and it makes the rule explainable
-- in one sentence, which matters more here than precision:
--
--     While you are paying monthly, nothing expires. When you are not, your whole
--     balance has 90 days left.
--
-- Because the deadline hangs off the balance rather than the grant, credit restores need no
-- special handling: cancelling a session in time returns the credit to a balance whose
-- deadline is untouched, so book-then-cancel cannot be used to buy more time.

alter table public.credit_balances
  add column if not exists expires_at timestamptz;

comment on column public.credit_balances.expires_at is
  'When the whole live balance expires. Null = never (the client has an active subscription, '
  'or nobody has ever set one). Maintained by _refresh_credit_deadline / set_credit_deadline.';

-- ---------------------------------------------------------------------------
-- The rule, in one place
-- ---------------------------------------------------------------------------

-- Recompute a client's deadline after a grant. _candidate is the deadline the grant would
-- like to impose; null means "this grant has no opinion".
--
-- An active subscription always wins and clears the deadline: past_due and paused count as
-- subscribed, because a card retry is not the same as walking away, and starting a 90-day
-- clock during one would punish a payment blip. Only 'canceled' ends the protection.
--
-- Otherwise the deadline only ever moves LATER. Buying a second package while the first is
-- still live should never shorten the runway a client already had.
create or replace function public._refresh_credit_deadline(
  _tenant uuid,
  _client uuid,
  _candidate timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _subscribed boolean;
begin
  select exists (
    select 1 from public.subscriptions s
    where s.tenant_id = _tenant
      and s.client_id = _client
      and s.status in ('active','past_due','paused')
  ) into _subscribed;

  if _subscribed then
    update public.credit_balances
      set expires_at = null, updated_at = now()
      where tenant_id = _tenant and client_id = _client;
  elsif _candidate is not null then
    update public.credit_balances
      set expires_at = greatest(coalesce(expires_at, _candidate), _candidate), updated_at = now()
      where tenant_id = _tenant and client_id = _client;
  end if;
end;
$$;

-- grant_credits keeps its exact signature (adding a parameter would create an overload, not
-- a replacement, and every call site names its arguments). _expires_at now does two jobs:
-- it is still stamped on the ledger row as the audit record of what deadline this particular
-- grant carried, and it is now also the candidate deadline for the balance.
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
declare
  _balance integer;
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

  _balance := public._apply_credit(
    _tenant, _client, _amount, _type,
    null, _order, _subscription, _package, _note, auth.uid(), _expires_at
  );

  -- After _apply_credit, so the balance row is guaranteed to exist. Same transaction, so a
  -- grant can never land without its deadline.
  perform public._refresh_credit_deadline(_tenant, _client, _expires_at);

  return _balance;
end;
$$;

-- Hard-set a deadline, bypassing the extend-only rule. Two callers:
--   * the Stripe webhook, when a subscription ends — the remaining balance gets a fresh
--     90 days from the cancellation date, not from whenever each credit was granted. A
--     two-year subscriber should not lose everything the moment they stop paying.
--   * the trainer, to extend or waive for one client. This is the "she paid in October and
--     I honoured two of them" case, which until now could only be done by hand.
-- Null clears it (credits never expire again until something sets a new one).
create or replace function public.set_credit_deadline(
  _tenant uuid,
  _client uuid,
  _deadline timestamptz
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;

  -- The balance row may not exist yet for a client who has never transacted.
  insert into public.credit_balances (tenant_id, client_id, balance)
    values (_tenant, _client, 0)
    on conflict (tenant_id, client_id) do nothing;

  update public.credit_balances
    set expires_at = _deadline, updated_at = now()
    where tenant_id = _tenant and client_id = _client;

  return _deadline;
end;
$$;

-- ---------------------------------------------------------------------------
-- The sweep
-- ---------------------------------------------------------------------------

-- Idempotent, in the shape of expire_invitations(): forfeit whatever is left on any balance
-- whose deadline has passed, then clear the deadline so a second run is a no-op.
--
-- The forfeit goes through _apply_credit like every other movement, so it locks the row,
-- writes a 'expire' ledger entry with a balance_after snapshot, and shows up in the client's
-- history as a thing that happened rather than a number that quietly changed.
create or replace function public.expire_credits()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row   record;
  _count integer := 0;
begin
  for _row in
    select tenant_id, client_id, balance
      from public.credit_balances
     where expires_at is not null
       and expires_at < now()
       and balance > 0
     order by tenant_id, client_id
  loop
    perform public._apply_credit(
      _row.tenant_id, _row.client_id, -_row.balance, 'expire',
      null, null, null, null, 'Credits expired', null, null
    );
    _count := _count + 1;
  end loop;

  -- Clear every passed deadline, including balances that were already at zero — otherwise
  -- the next grant would land against a deadline that is already in the past and be swept
  -- away on the same night it was bought.
  update public.credit_balances
    set expires_at = null, updated_at = now()
    where expires_at is not null and expires_at < now();

  return _count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tenant-level policy knobs
-- ---------------------------------------------------------------------------

-- tenants.policies is jsonb and holds cancellation_window_hours, which until now was set
-- only by the seed and editable nowhere. Rather than granting the whole column (which would
-- let a crafted request rewrite arbitrary policy JSON), expose exactly the two integers the
-- business screen edits.
create or replace function public.set_tenant_policies(
  _tenant uuid,
  _cancellation_window_hours integer,
  _credit_validity_days integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;
  if _cancellation_window_hours < 0 or _cancellation_window_hours > 336 then
    raise exception 'cancellation window must be between 0 and 336 hours';
  end if;
  if _credit_validity_days < 1 or _credit_validity_days > 3650 then
    raise exception 'credit validity must be between 1 and 3650 days';
  end if;

  update public.tenants
    set policies = policies
      || jsonb_build_object('cancellation_window_hours', _cancellation_window_hours)
      || jsonb_build_object('credit_validity_days', _credit_validity_days)
    where id = _tenant;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

-- Revoking from `public` removes the implicit grant every role inherits, so anything that
-- should still work needs naming explicitly — service_role included. It is the server
-- identity (the Stripe webhook and the cron both run as it), and forgetting it here would
-- have made subscription cancellation silently fail to start the credit clock.

-- Internal: reachable only from the RPCs above, like _apply_credit. Those are SECURITY
-- DEFINER and owned by postgres, so they can still call it.
revoke execute on function public._refresh_credit_deadline(uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;

-- The sweep destroys money, so it belongs to the cron alone. A trainer expiring a roster on
-- demand is not a feature, and a client running it would be an attack.
revoke execute on function public.expire_credits() from public, anon, authenticated;
grant execute on function public.expire_credits() to service_role;

revoke execute on function public.set_credit_deadline(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.set_credit_deadline(uuid, uuid, timestamptz)
  to authenticated, service_role;

revoke execute on function public.set_tenant_policies(uuid, integer, integer) from public, anon;
grant execute on function public.set_tenant_policies(uuid, integer, integer)
  to authenticated, service_role;
