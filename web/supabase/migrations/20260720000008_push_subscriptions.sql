-- Web-push subscriptions — one row per browser/device that has granted notification
-- permission. Unlike `notifications` (server-authored, SELECT-only), a subscription is
-- genuinely user-owned data: the endpoint + keys come from the browser's PushManager, so
-- the row is created and deleted BY the client. RLS scopes every row to its owner.
--
-- Sends run server-side with the service role (bypasses RLS), reading whichever recipient's
-- subscriptions a notification is addressed to. A dependent has no browser of their own, so
-- pushes for them are already re-addressed to their guardian upstream (see notifyTarget);
-- this table therefore only ever holds a real login's own devices.

create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  -- The push service URL is globally unique per browser+VAPID pair; it's the natural key
  -- and lets a re-subscribe upsert rather than pile up duplicates.
  endpoint     text not null unique,
  -- The subscription's public key + auth secret, needed to encrypt each payload.
  p256dh       text not null,
  auth         text not null,
  user_agent   text,
  created_at   timestamptz not null default now(),
  -- Touched on every re-subscribe so a future prune can drop devices that went quiet.
  last_seen_at timestamptz not null default now()
);

-- The send query: all of a recipient's devices.
create index push_subscriptions_profile_idx
  on public.push_subscriptions (profile_id);

alter table public.push_subscriptions enable row level security;

-- A user manages only their own devices. Reads by the sender go through the service role,
-- which bypasses RLS, so no staff/guardian read policy is needed here.
create policy push_subscriptions_select on public.push_subscriptions
  for select to authenticated
  using (profile_id = public.current_profile_id());

create policy push_subscriptions_insert on public.push_subscriptions
  for insert to authenticated
  with check (profile_id = public.current_profile_id());

create policy push_subscriptions_update on public.push_subscriptions
  for update to authenticated
  using (profile_id = public.current_profile_id())
  with check (profile_id = public.current_profile_id());

create policy push_subscriptions_delete on public.push_subscriptions
  for delete to authenticated
  using (profile_id = public.current_profile_id());

-- This project revokes default privileges, so the table is unreachable until granted. The
-- policies above are the real gate; the grant just makes the operations reachable.
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;
