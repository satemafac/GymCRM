-- One-off program sales: a public product page that sells to a stranger and provisions their
-- account without the trainer touching anything.
--
-- This is the FIRST public-read surface in the schema. Everything else in this database is
-- reachable only by an authenticated member of a tenant; a storefront cannot be, because the
-- whole point is that someone who has never heard of the studio can open the link from TikTok
-- and buy. So the exposure is drawn as narrowly as the feature allows: `anon` may read
-- PUBLISHED programs and nothing else, and the table deliberately holds no data that isn't
-- already meant for a shop window.

create table public.programs (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  -- The public URL is /p/<tenant-slug>/<program-slug>, so this only has to be unique inside
  -- the tenant — two studios may each sell a "12-week-shred" without fighting over the name.
  slug            text not null,
  title           text not null,
  summary         text,
  description     text,
  price_cents     integer not null,
  currency        text not null default 'usd',
  -- Unpublished is the default. A half-written product must never be reachable by guessing
  -- its URL, and "publish" should be a deliberate act rather than the consequence of saving.
  is_published    boolean not null default false,
  stripe_price_id text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint programs_title_not_blank check (length(btrim(title)) > 0),
  constraint programs_slug_shape check (slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  -- Free is not a sale. A zero-price "purchase" would provision an account through a payment
  -- flow that never charged anything, which is a giveaway wearing a checkout's clothes.
  constraint programs_price_positive check (price_cents > 0)
);

create unique index programs_tenant_slug_idx on public.programs (tenant_id, lower(slug));
-- The storefront lookup: published programs for one tenant.
create index programs_published_idx on public.programs (tenant_id) where is_published;

create table public.program_purchases (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references public.tenants (id) on delete cascade,
  -- restrict, not cascade: a sold program must not be deletable out from under the receipt.
  program_id        uuid not null references public.programs (id) on delete restrict,
  -- Null until provisioning resolves the buyer to a profile. The email is what we actually
  -- have at the moment money changes hands.
  client_id         uuid references public.profiles (id) on delete set null,
  buyer_email       text not null,
  amount_cents      integer not null,
  currency          text not null default 'usd',
  -- THE idempotency key. Stripe retries webhooks, and a replay must not create a second
  -- account or a second grant. Same guarantee `fulfillOrder` already relies on for packages.
  stripe_session_id text not null unique,
  provisioned_at    timestamptz,
  created_at        timestamptz not null default now()
);

create index program_purchases_tenant_idx
  on public.program_purchases (tenant_id, created_at desc);

alter table public.programs enable row level security;
alter table public.program_purchases enable row level security;

-- The storefront. Anyone at all may read a PUBLISHED program — that is the feature.
-- Unpublished rows stay invisible to everyone but staff.
create policy programs_public_select on public.programs
  for select to anon, authenticated
  using (is_published);

create policy programs_staff_select on public.programs
  for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

create policy programs_staff_write on public.programs
  for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

-- Receipts are staff-readable and server-written. No client-facing policy: a buyer's proof of
-- purchase is the email they receive, not a row they can query, and no INSERT policy exists
-- because a self-declared purchase would be a free program.
create policy program_purchases_staff_select on public.program_purchases
  for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

grant select on public.programs to anon;
grant select, insert, update, delete on public.programs to authenticated;
grant select on public.program_purchases to authenticated;
grant select, insert, update, delete on public.programs to service_role;
grant select, insert, update, delete on public.program_purchases to service_role;
