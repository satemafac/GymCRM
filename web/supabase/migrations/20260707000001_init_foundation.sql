-- Phase 0 foundation: multi-tenant core (tenants, profiles, tenant_members, invitations)
-- Authoritative schema + RLS. Drizzle (src/db/schema.ts) mirrors these tables for typed queries.
-- Feature tables (bookings, credits, workouts, check-ins) arrive in Phases 1-2.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('owner', 'trainer', 'client', 'admin');
create type public.client_type as enum ('in_person', 'virtual', 'hybrid');
create type public.member_status as enum ('active', 'invited', 'inactive');
create type public.invitation_status as enum ('pending', 'accepted', 'expired', 'revoked');

-- ---------------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: 1:1 with auth.users. Identity + onboarding baseline (PRD 3.8).
-- Canonical units are metric (height_cm, weight_kg); the UI converts to imperial.
-- Client-only fields stay null for trainers.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  email               text,
  full_name           text,
  phone               text,
  avatar_url          text,
  gender              text,
  birth_date          date,
  height_cm           numeric(5,2),
  weight_kg           numeric(5,2),
  goals               text,
  limitations         text,          -- injury history / limitations
  training_frequency  text,          -- free text, e.g. "3x/week"
  client_type         public.client_type,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- tenants: one per trainer business (multi-tenant from day one).
-- branding/locations/policies are jsonb so Phase 0 needn't model them fully.
-- ---------------------------------------------------------------------------
create table public.tenants (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,   -- subdomain / booking-link key
  branding    jsonb not null default '{"theme":"dark"}'::jsonb,  -- {logo_url, primary_color, accent_color, theme}
  locations   jsonb not null default '[]'::jsonb,                -- [{id, name, slug, timezone}]
  policies    jsonb not null default '{}'::jsonb,                -- {cancellation_window_hours, ...}
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger tenants_set_updated_at
  before update on public.tenants
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- tenant_members: user <-> tenant link carrying the role. A user may belong to
-- several tenants (e.g. a client of two trainers), so role lives here, not on profiles.
-- ---------------------------------------------------------------------------
create table public.tenant_members (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        public.app_role not null,
  status      public.member_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tenant_id, user_id)
);

create index tenant_members_tenant_idx on public.tenant_members (tenant_id);
create index tenant_members_user_idx   on public.tenant_members (user_id);

create trigger tenant_members_set_updated_at
  before update on public.tenant_members
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- invitations: trainer invites a client (or another trainer) into a tenant.
-- ---------------------------------------------------------------------------
create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  email       text,
  phone       text,
  role        public.app_role not null default 'client',
  invited_by  uuid references public.profiles (id) on delete set null,
  token       uuid not null unique default gen_random_uuid(),
  status      public.invitation_status not null default 'pending',
  expires_at  timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (email is not null or phone is not null)
);

create index invitations_tenant_status_idx on public.invitations (tenant_id, status);

create trigger invitations_set_updated_at
  before update on public.invitations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Auth hook: create a profile row when a new auth user is created.
-- Identity only; tenant membership is set up by app code (create_tenant / accept_invitation).
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'phone'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS helper functions (security definer to avoid recursive policy evaluation).
-- ---------------------------------------------------------------------------
create or replace function public.is_tenant_member(_tenant uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.tenant_members
    where tenant_id = _tenant
      and user_id = auth.uid()
      and status = 'active'
  );
$$;

create or replace function public.has_tenant_role(_tenant uuid, _roles public.app_role[])
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.tenant_members
    where tenant_id = _tenant
      and user_id = auth.uid()
      and status = 'active'
      and role = any(_roles)
  );
$$;

-- true when the caller shares any tenant with _other_user (trainer<->client visibility)
create or replace function public.shares_tenant_with(_other_user uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.tenant_members me
    join public.tenant_members them on them.tenant_id = me.tenant_id
    where me.user_id = auth.uid()
      and me.status = 'active'
      and them.user_id = _other_user
      and them.status = 'active'
  );
$$;

-- ---------------------------------------------------------------------------
-- Transactional RPCs for the chicken-and-egg writes (bypass RLS safely).
-- ---------------------------------------------------------------------------

-- Trainer creates their tenant and becomes owner, atomically.
create or replace function public.create_tenant(_name text, _slug text, _branding jsonb default '{"theme":"dark"}'::jsonb)
returns public.tenants
language plpgsql
security definer
set search_path = ''
as $$
declare
  _tenant public.tenants;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  insert into public.tenants (name, slug, branding)
  values (_name, _slug, coalesce(_branding, '{"theme":"dark"}'::jsonb))
  returning * into _tenant;

  insert into public.tenant_members (tenant_id, user_id, role, status)
  values (_tenant.id, auth.uid(), 'owner', 'active');

  return _tenant;
end;
$$;

-- Invitee accepts an invite: validates it, joins the tenant, marks it accepted.
create or replace function public.accept_invitation(_token uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _inv public.invitations;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into _inv from public.invitations where token = _token for update;

  if _inv.id is null then
    raise exception 'invitation not found';
  end if;
  if _inv.status <> 'pending' then
    raise exception 'invitation is %', _inv.status;
  end if;
  if _inv.expires_at < now() then
    update public.invitations set status = 'expired' where id = _inv.id;
    raise exception 'invitation expired';
  end if;

  insert into public.tenant_members (tenant_id, user_id, role, status)
  values (_inv.tenant_id, auth.uid(), _inv.role, 'active')
  on conflict (tenant_id, user_id) do update set status = 'active';

  update public.invitations
    set status = 'accepted', accepted_at = now()
    where id = _inv.id;

  return _inv.tenant_id;
end;
$$;

-- Safe, public-readable invite details for the acceptance page (invitee isn't a member yet).
create or replace function public.invitation_details(_token uuid)
returns table (
  tenant_name text,
  email text,
  role public.app_role,
  status public.invitation_status,
  expires_at timestamptz
)
language sql
security definer
set search_path = ''
stable
as $$
  select t.name, i.email, i.role, i.status, i.expires_at
  from public.invitations i
  join public.tenants t on t.id = i.tenant_id
  where i.token = _token;
$$;

-- Idempotent expiry sweep, called by the Vercel Cron route.
create or replace function public.expire_invitations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _count integer;
begin
  update public.invitations
    set status = 'expired'
    where status = 'pending' and expires_at < now();
  get diagnostics _count = row_count;
  return _count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.tenants        enable row level security;
alter table public.tenant_members enable row level security;
alter table public.invitations    enable row level security;

-- profiles: see your own + anyone who shares a tenant with you; edit your own
-- (trainers/owners may edit a shared client's profile during onboarding).
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_tenant_with(id));

create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy profiles_update_by_coach on public.profiles for update to authenticated
  using (
    id <> auth.uid()
    and exists (
      select 1
      from public.tenant_members me
      join public.tenant_members them on them.tenant_id = me.tenant_id
      where me.user_id = auth.uid() and me.status = 'active'
        and me.role in ('owner','trainer','admin')
        and them.user_id = public.profiles.id and them.status = 'active'
    )
  );

-- tenants: members can read; owners/admins can update. Creation goes through create_tenant().
create policy tenants_select on public.tenants for select to authenticated
  using (public.is_tenant_member(id));

create policy tenants_update on public.tenants for update to authenticated
  using (public.has_tenant_role(id, array['owner','admin']::public.app_role[]))
  with check (public.has_tenant_role(id, array['owner','admin']::public.app_role[]));

-- tenant_members: members see co-members; owners/trainers/admins manage. Self-joins go through RPCs.
create policy members_select on public.tenant_members for select to authenticated
  using (public.is_tenant_member(tenant_id));

create policy members_manage on public.tenant_members for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- invitations: coaches manage invites within their tenant. Token lookup for acceptance is via RPC.
create policy invitations_manage on public.invitations for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- ---------------------------------------------------------------------------
-- API role privileges. RLS is the actual gate for `authenticated`; `service_role`
-- bypasses RLS but still needs base table privileges. `anon` only executes the
-- public RPCs (SECURITY DEFINER), e.g. invitation_details on the accept page.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;
