-- Mass email: who may be emailed, and what was sent.
--
-- Two tables, and the important one is `email_recipients`.
--
-- UNSUBSCRIBE HAS TO WORK WITHOUT A LOGIN. That is not a nicety — a bulk email to a client
-- list is commercial email, and the one-click opt-out has to work from the recipient's inbox,
-- on a phone, without remembering a password. So each (tenant, person) pair carries a long
-- random token that goes in the link; the public route verifies the token and nothing else.
-- No session, no secret to manage, no HMAC key that would need rotating.
--
-- Tokens are per-tenant on purpose. Unsubscribing from one trainer's list must not silence a
-- different trainer the same person also trains with.

create table public.email_recipients (
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  -- 64 hex chars of randomness: URL-safe without encoding, and far past guessing.
  -- Unsubscribing someone else would be a real harm, so this is the only credential the
  -- public route accepts.
  --
  -- Built from two gen_random_uuid() calls rather than the more obvious
  -- `encode(gen_random_bytes(32), 'hex')`. gen_random_bytes comes from pgcrypto, which is NOT
  -- on the hosted project's search path — that version applied cleanly on local Postgres and
  -- died on production with "function gen_random_bytes(integer) does not exist". gen_random_uuid
  -- is core since PG13 and is already the default for every id in this schema, so it works in
  -- both places without an extension. Two v4 UUIDs is 244 bits of entropy.
  token        text not null unique
                 default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  -- Null = still subscribed. A timestamp rather than a boolean so we can answer "when did
  -- they leave", which matters if anyone ever disputes having been emailed.
  opted_out_at timestamptz,
  created_at   timestamptz not null default now(),
  primary key (tenant_id, profile_id)
);

-- The send query: everyone in this tenant still subscribed.
create index email_recipients_subscribed_idx
  on public.email_recipients (tenant_id)
  where opted_out_at is null;

-- What was sent, to whom, by whom. Kept because "did Terrence already email the Frederick
-- group about the schedule change?" is a question that gets asked, and because an audit trail
-- is the honest counterpart to holding a mailing list.
create table public.email_campaigns (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  -- Null = sent to every client on the roster rather than one segment. The tag may later be
  -- deleted; the campaign record outlives it, so keep the name we actually addressed.
  tag_id          uuid references public.tags (id) on delete set null,
  segment_name    text not null,
  subject         text not null,
  body            text not null,
  -- What actually happened, not what was attempted.
  sent_count      integer not null default 0,
  failed_count    integer not null default 0,
  skipped_count   integer not null default 0,
  sent_by         uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint email_campaigns_subject_not_blank check (length(btrim(subject)) > 0),
  constraint email_campaigns_body_not_blank check (length(btrim(body)) > 0)
);

create index email_campaigns_tenant_idx
  on public.email_campaigns (tenant_id, created_at desc);

alter table public.email_recipients enable row level security;
alter table public.email_campaigns enable row level security;

-- Staff read the roster's subscription state so the composer can say "12 clients, 1
-- unsubscribed" before anything is sent.
create policy email_recipients_select on public.email_recipients
  for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

-- No INSERT/UPDATE/DELETE policy for anyone, deliberately. Rows are created by the sender and
-- flipped by the public unsubscribe route, both with the service role. A trainer must not be
-- able to un-unsubscribe someone who opted out — that is the entire point of an opt-out, and
-- leaving it to application code would make it a matter of remembering.
create policy email_campaigns_select on public.email_campaigns
  for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

-- Campaigns are server-authored too: the row is written after the send reports back, so it
-- records what happened rather than what was requested.

grant select on public.email_recipients to authenticated;
grant select on public.email_campaigns to authenticated;
grant select, insert, update, delete on public.email_recipients to service_role;
grant select, insert, update, delete on public.email_campaigns to service_role;
