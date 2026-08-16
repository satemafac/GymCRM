-- Client tags — the segmentation Phase 3's mass email is addressed to.
--
-- The gap this closes, in the roadmap's words: "No way to email 'all Maryland clients' at
-- once." A tag is a free-form label the trainer puts on clients ("Frederick", "Vienna",
-- "12-week program", "lapsed"), and a mass email is sent to everyone carrying one.
--
-- STAFF-ONLY, deliberately. Tags are an internal CRM annotation, not something a client
-- should read about themselves — "lapsed" or "price-sensitive" is exactly the kind of note a
-- trainer needs to keep and a client should never see. So unlike most tables here there is no
-- client-facing policy at all, not even for their own row.

create table public.tags (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  constraint tags_name_not_blank check (length(btrim(name)) > 0),
  constraint tags_name_length check (length(name) <= 40)
);

-- One "Frederick" per tenant, however it was capitalised on the day. Case-insensitive because
-- a trainer typing "frederick" months later means the existing tag, not a second one that
-- silently splits their mailing list in half.
create unique index tags_tenant_name_idx on public.tags (tenant_id, lower(name));

create table public.client_tags (
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  client_id  uuid not null references public.profiles (id) on delete cascade,
  tag_id     uuid not null references public.tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, tag_id)
);

-- The mass-email query: everyone carrying this tag.
create index client_tags_tag_idx on public.client_tags (tenant_id, tag_id);

alter table public.tags enable row level security;
alter table public.client_tags enable row level security;

create policy tags_select on public.tags
  for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

create policy tags_write on public.tags
  for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

create policy client_tags_select on public.client_tags
  for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

create policy client_tags_write on public.client_tags
  for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

-- This project revokes default privileges, so a table is unreachable until granted. The
-- policies above are the real gate; the grant only makes the operations reachable. `anon` gets
-- nothing — there is no public surface for either table.
grant select, insert, update, delete on public.tags to authenticated;
grant select, insert, update, delete on public.client_tags to authenticated;
grant select, insert, update, delete on public.tags to service_role;
grant select, insert, update, delete on public.client_tags to service_role;
