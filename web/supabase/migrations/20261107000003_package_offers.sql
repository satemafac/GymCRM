-- Packages (O22, his email of 2026-11-05): edit one, remove one, and send one to a single client.
--
-- Editing needs nothing here — packages_manage already lets staff update their packages, and
-- nobody who has bought is affected: an order snapshots its session count and price at checkout,
-- and a subscription renews from subscriptions.sessions_per_cycle at the price Stripe holds.
--
-- Removing: a package somebody has bought cannot be deleted. Its orders, subscription and credit
-- history point at it (on delete set null), so deleting it would strip the name from his sales
-- and from the client's credit history, and leave a live subscription renewing without the
-- package its renewals read (credit validity, programming). One rule, `package_in_use`, decides
-- for the guard and for the screen that offers Remove only where it will work.
--
-- Sending: a package_offers row puts one package in front of one client — on their screen, and
-- buyable at checkout even when it is hidden from the shop (is_active = false). The trainer can
-- withdraw it; nothing else about an offer changes after it is made.

-- ---- removing --------------------------------------------------------------------------------
create function public.package_in_use(_package uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.orders o where o.package_id = _package and o.status in ('paid', 'refunded'))
      or exists (select 1 from public.subscriptions s where s.package_id = _package)
      or exists (select 1 from public.credit_ledger l where l.package_id = _package)
$$;
-- Internal: whether a package has been bought is the studio's business. The guard below and the
-- staff-only reader run it as its owner.
revoke execute on function public.package_in_use(uuid) from public, anon, authenticated;
grant execute on function public.package_in_use(uuid) to service_role;

create function public.packages_guard_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A workspace being deleted takes its packages, orders and all with it; by the time the cascade
  -- reaches a package the tenant row is gone, and there is no history left to protect.
  if not exists (select 1 from public.tenants t where t.id = old.tenant_id) then
    return old;
  end if;
  if public.package_in_use(old.id) then
    raise exception 'package_in_use'
      using hint = 'Someone has bought this package, so it stays for their history. Hide it from the shop instead.';
  end if;
  return old;
end;
$$;
create trigger packages_guard_delete
  before delete on public.packages
  for each row execute function public.packages_guard_delete();

-- The packages of a workspace that have been bought — for the trainer's screen, so Remove appears
-- only where it will work. Staff only; everyone else gets nothing.
create function public.packages_in_use(_tenant uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.packages p
   where p.tenant_id = _tenant
     and public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[])
     and public.package_in_use(p.id)
$$;
revoke execute on function public.packages_in_use(uuid) from public, anon;
grant execute on function public.packages_in_use(uuid) to authenticated, service_role;

-- ---- sending ---------------------------------------------------------------------------------
alter type public.notification_type add value if not exists 'package_offered';

create table public.package_offers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  package_id uuid not null references public.packages(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
create index package_offers_client_idx on public.package_offers (tenant_id, client_id) where withdrawn_at is null;
create index package_offers_package_idx on public.package_offers (package_id);

-- The package must be this workspace's own and the client on its roster — the client is who is
-- allowed to buy through it, so a wrong id here is a sale to the wrong person.
create function public.package_offers_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.packages p where p.id = new.package_id and p.tenant_id = new.tenant_id) then
    raise exception 'That package is not this workspace''s.';
  end if;
  if not exists (
    select 1 from public.tenant_members m
     where m.tenant_id = new.tenant_id and m.user_id = new.client_id and m.role = 'client' and m.status = 'active'
  ) then
    raise exception 'That client is not on this roster.';
  end if;
  return new;
end;
$$;
create trigger package_offers_check
  before insert on public.package_offers
  for each row execute function public.package_offers_check();

alter table public.package_offers enable row level security;

-- The client (or the guardian of a family member) sees offers made to them; staff see their
-- workspace's. Only staff make or withdraw one.
create policy package_offers_select on public.package_offers for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));
create policy package_offers_insert on public.package_offers for insert to authenticated
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]) and withdrawn_at is null);
create policy package_offers_withdraw on public.package_offers for update to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- Default privileges are revoked in this project: name every role, service_role included. An
-- offer is withdrawn, never rewritten — so the only column anyone may update is withdrawn_at.
grant select, insert on public.package_offers to authenticated;
grant update (withdrawn_at) on public.package_offers to authenticated;
grant select, insert, update, delete on public.package_offers to service_role;

-- The offers still waiting on their client: not withdrawn, and not since bought. An offer that is
-- taken up is never withdrawn, so the workspace's offers only grow; reading them all to filter in
-- the app would one day pass PostgREST's 1000-row cap without a word. SECURITY INVOKER (the
-- table's RLS decides) and staff-only.
create function public.waiting_package_offers(_tenant uuid)
returns table (id uuid, package_id uuid, client_id uuid, created_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.id, o.package_id, o.client_id, o.created_at
    from public.package_offers o
   where o.tenant_id = _tenant
     and o.withdrawn_at is null
     and public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[])
     and not exists (
       select 1 from public.orders r
        where r.client_id = o.client_id and r.package_id = o.package_id
          and r.status = 'paid' and r.created_at >= o.created_at
     )
   order by o.created_at desc
$$;
revoke execute on function public.waiting_package_offers(uuid) from public, anon;
grant execute on function public.waiting_package_offers(uuid) to authenticated, service_role;
