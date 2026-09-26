-- In-app messaging: a free-flowing conversation between a client and their trainer.
--
-- Terrence's first-listed item in his 2026-09-09 email, and the thing he described on the
-- 2026-09-07 call: "while they're doing their check-ins or if they send like a video, I'll be
-- able to look in the app … and then respond in the app instead of sending me a text."
-- Until now every piece of two-way text in the app was anchored to an object — a check-in
-- thread, a form-check review note. This is the conversation that isn't about anything in
-- particular.
--
-- ONE THREAD PER CLIENT, SHARED BY ALL STAFF — not one per trainer-client pair. Staff
-- invites exist as of 2026-09-17, so a tenant can have more than one trainer. A client
-- messaging "the studio" should not have their conversation disappear because the trainer
-- who first replied has left, and it matches how check-in threads already work: any staff
-- member reads and answers. `client_id` IS the thread; there is no conversations table.
--
-- No Realtime. It has never been used in this app, and introducing it under a feature where
-- a leak exposes private conversations would put a brand-new, unreviewed RLS surface on the
-- most sensitive text in the product. The thread view polls for new rows through the
-- browser client — the same SELECT policy applies — and notifications cover the app being
-- closed. Realtime is the documented upgrade path.

alter type public.notification_type add value if not exists 'message_received';

create table public.messages (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  -- The client whose conversation this is. The thread key.
  client_id   uuid not null references public.profiles (id) on delete cascade,
  -- Who wrote it. Always the caller — see messages_insert.
  author_id   uuid not null references public.profiles (id) on delete cascade,
  body        text not null,
  -- Which side of the conversation wrote it. SET BY TRIGGER, never trusted from the request:
  -- unread counts and read receipts both key off it, and a client able to write
  -- from_staff=true could forge a message that appears to come from their trainer.
  from_staff  boolean not null default false,
  -- When the OTHER side read it. A staff message is read when the client (or their guardian)
  -- opens the thread; a client message is read when any staff member does.
  read_at     timestamptz,
  created_at  timestamptz not null default now(),

  -- Non-empty and bounded. 4000 is a long message and still not a document; the upper bound
  -- exists so a paste of an entire meal-plan PDF's text fails loudly rather than landing.
  constraint messages_body_length check (char_length(btrim(body)) between 1 and 4000)
);

-- The thread, in order.
create index messages_thread_idx on public.messages (client_id, created_at);
-- The trainer's inbox: newest activity across the tenant.
create index messages_tenant_recent_idx on public.messages (tenant_id, created_at desc);
-- Unread counts, which are read on every page load of the inbox and the nav.
create index messages_unread_idx on public.messages (tenant_id, from_staff) where read_at is null;

-- --------------------------------------------------------------------------
-- Who wrote it, decided by the database
-- --------------------------------------------------------------------------

create or replace function public.messages_set_side()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.from_staff := exists (
    select 1 from public.tenant_members m
    where m.tenant_id = new.tenant_id
      and m.user_id = new.author_id
      and m.status = 'active'
      and m.role in ('owner', 'trainer', 'admin')
  );
  -- A message cannot arrive already read — that would be a way to send something the other
  -- side is never told about.
  new.read_at := null;
  return new;
end;
$$;

create trigger messages_set_side
  before insert on public.messages
  for each row execute function public.messages_set_side();

revoke execute on function public.messages_set_side() from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- RLS
-- --------------------------------------------------------------------------

alter table public.messages enable row level security;

-- A client (or their guardian) reads their own thread; staff read every thread in the tenant.
create policy messages_select on public.messages for select to authenticated
  using (
    public.manages_client(client_id)
    or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
  );

-- You are always the author of what you send — `author_id = current_profile_id()`, not
-- `manages_client(author_id)` as the check-in thread uses. A guardian may WRITE on their
-- dependent's thread, but in their own name: a message a parent typed should say so.
--
-- The thread must belong to an active CLIENT of this tenant. Without that, a staff member
-- could open a "conversation" keyed on another staff member's profile, or on a profile in a
-- different tenant entirely.
create policy messages_insert on public.messages for insert to authenticated
  with check (
    author_id = public.current_profile_id()
    and (
      public.manages_client(client_id)
      or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
    )
    and exists (
      select 1 from public.tenant_members m
      where m.tenant_id = messages.tenant_id
        and m.user_id = messages.client_id
        and m.role = 'client'
        and m.status = 'active'
    )
  );

-- No UPDATE policy and no DELETE policy, on purpose.
--
-- No edit: the only field that legitimately changes after sending is read_at, and a row
-- policy can say WHO may update but not WHICH COLUMNS — the lesson of the check-in thread,
-- where the update policy had to repeat the thread-membership clause to stop a message being
-- moved onto a stranger's thread. read_at goes through mark_thread_read instead.
--
-- No delete: a coaching conversation is a record. "Unsend" is a reasonable later feature;
-- silently rewriting what a client was told is not.

-- --------------------------------------------------------------------------
-- Marking a thread read
-- --------------------------------------------------------------------------

-- Marks the OTHER side's messages in one thread as read. Staff clear client messages;
-- the client (or guardian) clears staff messages. Nobody can mark their own messages read,
-- which is what would make a read receipt meaningless.
create or replace function public.mark_thread_read(_tenant uuid, _client uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _is_staff boolean := public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]);
  _n integer;
begin
  if not (_is_staff or public.manages_client(_client)) then
    raise exception 'not allowed';
  end if;

  update public.messages
    set read_at = now()
    where tenant_id = _tenant
      and client_id = _client
      and read_at is null
      -- Staff read the client's words; the client reads staff's.
      and from_staff = (not _is_staff);
  get diagnostics _n = row_count;
  return _n;
end;
$$;

-- --------------------------------------------------------------------------
-- Grants
-- --------------------------------------------------------------------------

-- Default privileges are revoked in this project (20260719000003), so the table is
-- unreachable until granted — service_role included. The notifier writes as service_role.
grant select, insert on public.messages to authenticated;
grant all on public.messages to service_role;

revoke execute on function public.mark_thread_read(uuid, uuid) from public, anon;
grant execute on function public.mark_thread_read(uuid, uuid) to authenticated, service_role;
