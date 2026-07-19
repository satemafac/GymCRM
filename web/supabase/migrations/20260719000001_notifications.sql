-- In-app notifications for trainers and clients.
--
-- Rows are written server-side (service role) at exactly the points transactional email
-- is sent, so the two channels can never tell different stories. Reads are RLS-scoped to
-- the recipient, plus any guardian who manages that recipient — a dependent has no login,
-- so their notifications surface on the guardian's bell.
--
-- Like the money tables, there are NO write policies: content is server-authored, and the
-- only client-side mutation is marking read, via the RPC below.

create type public.notification_type as enum (
  'booking_requested',
  'booking_approved',
  'booking_declined',
  'booking_cancelled',
  'package_purchased',
  'subscription_renewed',
  'subscription_payment_failed',
  'credits_adjusted'
);

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  type         public.notification_type not null,
  title        text not null,
  body         text,
  -- Where the bell should take you (in-app path, e.g. '/dashboard').
  link         text,
  -- Set when the notification is about a specific booking, so a future UI can jump to it.
  booking_id   uuid references public.bookings (id) on delete set null,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);

-- The bell's query: newest-first for one recipient in one tenant.
create index notifications_recipient_idx
  on public.notifications (tenant_id, recipient_id, created_at desc);
-- Unread badge count.
create index notifications_unread_idx
  on public.notifications (recipient_id)
  where read_at is null;

alter table public.notifications enable row level security;

create policy notifications_select on public.notifications
  for select to authenticated
  using (
    recipient_id = public.current_profile_id()
    or public.manages_client(recipient_id)
  );

-- Mark notifications read. Scoped to what the caller may see, so passing someone else's
-- ids is a no-op rather than an error. Null ids = mark everything read.
create or replace function public.mark_notifications_read(_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _me uuid := public.current_profile_id();
  _n  integer;
begin
  if _me is null then
    raise exception 'not authenticated';
  end if;

  update public.notifications n
     set read_at = now()
   where n.read_at is null
     and (n.recipient_id = _me or public.manages_client(n.recipient_id))
     and (_ids is null or n.id = any (_ids));

  get diagnostics _n = row_count;
  return _n;
end;
$$;

-- Privileges. This project revokes defaults, so a new table is unreachable until granted.
-- `authenticated` gets SELECT only: the read is RLS-gated, and writes are server-authored,
-- so withholding the privilege enforces that even if a policy were ever added by mistake.
-- Marking read still works for clients because the RPC below is SECURITY DEFINER.
grant select on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;

revoke execute on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated, service_role;
