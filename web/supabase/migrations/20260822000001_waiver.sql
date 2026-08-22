-- Client waiver: per-tenant text, versioned, accepted once per version.
--
-- Nothing legal existed in this app before now — no waiver, no terms, no consent capture.
-- The trigger for building it is a real incident: a client who paid for four sessions in
-- October 2025 resurfaced ten months later expecting them to still be there. The trainer
-- honoured two as a one-off and told her the policy had changed. The policy now needs to be
-- somewhere a client actually sees it, which means it needs a version and an acceptance.
--
-- Deliberately NOT backfilled. 20260720000005_onboarding.sql backfilled onboarded_at so
-- existing users weren't ambushed by a new form; the opposite reasoning applies to a
-- signature. Recording an acceptance nobody gave is the one thing a waiver must never do,
-- so everyone accepts on their next visit. Only demo clients exist today, so this costs
-- nothing.

-- ---------------------------------------------------------------------------
-- 1. The text lives on the tenant
-- ---------------------------------------------------------------------------

alter table public.tenants add column if not exists waiver_text text;
alter table public.tenants add column if not exists waiver_version integer not null default 0;

-- The version is DERIVED, never written by a caller. Editing the text bumps it, which
-- re-prompts every client exactly once. If the version were writable, an owner could
-- silently amend the terms people had already agreed to without anyone re-accepting —
-- and the column-scoped grant below would be the only thing standing in the way.
create or replace function public.tenants_bump_waiver_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.waiver_text is distinct from old.waiver_text then
    new.waiver_version := old.waiver_version + 1;
  else
    -- Pin it, so a crafted update naming waiver_version can't move it either.
    new.waiver_version := old.waiver_version;
  end if;
  return new;
end;
$$;

drop trigger if exists tenants_bump_waiver_version on public.tenants;
create trigger tenants_bump_waiver_version
  before update on public.tenants
  for each row execute function public.tenants_bump_waiver_version();

-- Widen the column-scoped grant from 20260720000007 by exactly one column. Still no slug,
-- branding, policies or locations, and still not waiver_version — the trigger owns that.
grant update (name, bio, waiver_text) on public.tenants to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Acceptances are append-only and server-authored
-- ---------------------------------------------------------------------------

create table if not exists public.waiver_acceptances (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  client_id      uuid not null references public.profiles (id) on delete cascade,
  waiver_version integer not null,
  accepted_at    timestamptz not null default now()
);

create index if not exists waiver_acceptances_client_idx
  on public.waiver_acceptances (tenant_id, client_id, waiver_version desc);

alter table public.waiver_acceptances enable row level security;

-- Read your own (or your dependent's); staff read their tenant's. There are deliberately NO
-- insert/update/delete policies — the same rule the money tables follow. A signature you can
-- edit is not a signature, and a client who could INSERT could claim any version at any time.
drop policy if exists waiver_acceptances_select on public.waiver_acceptances;
create policy waiver_acceptances_select on public.waiver_acceptances for select to authenticated
  using (
    public.manages_client(client_id)
    or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
  );

-- This project revokes default privileges (20260719000003), so a new table is unreachable
-- until granted — including for service_role, whose defaults do not survive that revoke in
-- practice. The policies above are the real gate; these grants only make the operations
-- reachable. `authenticated` gets SELECT and nothing else: the write path is the RPC.
revoke all on public.waiver_acceptances from anon, authenticated;
grant select on public.waiver_acceptances to authenticated;
grant select, insert, update, delete on public.waiver_acceptances to service_role;

-- The only way in. Stamps the CURRENT version and the SERVER clock, so neither can be
-- supplied by the caller. Idempotent per version: accepting twice is a no-op rather than a
-- duplicate row, because a double-tap should not read as two signatures.
create or replace function public.accept_waiver(_tenant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _me      uuid := public.current_profile_id();
  _version integer;
begin
  if _me is null then
    raise exception 'not signed in';
  end if;
  if not public.is_tenant_member(_tenant) then
    raise exception 'not allowed';
  end if;

  select waiver_version into _version from public.tenants where id = _tenant;
  if _version is null then
    raise exception 'no such tenant';
  end if;

  insert into public.waiver_acceptances (tenant_id, client_id, waiver_version)
  select _tenant, _me, _version
  where not exists (
    select 1 from public.waiver_acceptances
    where tenant_id = _tenant and client_id = _me and waiver_version = _version
  );
end;
$$;

-- service_role named explicitly: revoking from `public` drops the implicit grant every role
-- inherits, so omitting it here would leave the server identity unable to call this.
revoke all on function public.accept_waiver(uuid) from public, anon;
grant execute on function public.accept_waiver(uuid) to authenticated, service_role;
