-- Tasks — the trainer's to-do list (O12).
--
-- From Terrence's 2026-10-04 walkthrough of HubFit: "Tasks" sits in the main group beside
-- clients, check-ins and messages. HubFit's is a text box and an optional due date
-- (competitor-ux-notes §8a, #38–39); ours adds an optional CLIENT, because his to-dos are about
-- clients ("send Marcus his new programme") and HubFit makes you type the name into the text.
--
-- STAFF-ONLY, like client tags: a to-do that names a client ("chase Priya about her missed
-- payment") is exactly what that client must never read. No client-facing policy at all — not
-- even for a task about themselves.
--
-- Workspace-wide rather than per trainer: a one-trainer studio has one list, and a studio with
-- two trainers shares its follow-ups. `created_by` records who wrote it.

create table public.tasks (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  title      text not null,
  due_on     date,
  -- Optional. A client leaving the roster should not take the trainer's note with them, so a
  -- deleted profile clears the link and keeps the task.
  client_id  uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  done_at    timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_title_not_blank check (length(btrim(title)) > 0),
  constraint tasks_title_length check (length(title) <= 300)
);

-- The list: open first, by due date.
create index tasks_tenant_open_idx on public.tasks (tenant_id, done_at, due_on);

alter table public.tasks enable row level security;

create policy tasks_select on public.tasks
  for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

create policy tasks_write on public.tasks
  for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

-- The client named on a task must be on THIS workspace's roster. The write policy checks the
-- caller, not the target, so without this a crafted request could pin another workspace's
-- client id to a task — the same hole 20260926000002 closed for exercises on workout rows,
-- closed the same way: once, at the boundary, for every path that writes the column.
create or replace function public.tasks_client_on_roster()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.client_id is not null and not exists (
    select 1 from public.tenant_members m
     where m.tenant_id = new.tenant_id
       and m.user_id = new.client_id
       and m.role = 'client'
  ) then
    raise exception 'that client is not on your roster';
  end if;
  return new;
end;
$$;

revoke execute on function public.tasks_client_on_roster() from public, anon, authenticated;

create trigger tasks_client_on_roster
  before insert or update of client_id, tenant_id on public.tasks
  for each row execute function public.tasks_client_on_roster();

-- This project revokes default privileges, so the table is unreachable until granted; the
-- policies are the real gate. The service role is named on purpose (CLAUDE.md, 2026-08-22): a
-- cron or webhook that files a follow-up ("payment failed — check in with them") runs as it.
-- `anon` gets nothing.
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update, delete on public.tasks to service_role;

-- What the nav badge counts: open tasks due today or earlier, "today" being the studio's, not
-- the server's (UTC turns a 9pm task into tomorrow's). One call, because the layout runs on
-- every navigation and every silent refresh (CLAUDE.md: the idle refresh is the most expensive
-- path in the app) — two queries there is a cost paid all day.
--
-- "Today" is worked out the way tenantToday() does it in the app (lib/check-in-data.ts): the
-- first active location's timezone, New York if there is none. Invoker rights, so RLS answers
-- who may count: staff get the number, anyone else gets 0.
create or replace function public.due_task_count(_tenant uuid)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
    from public.tasks t
   where t.tenant_id = _tenant
     and t.done_at is null
     and t.due_on <= (now() at time zone coalesce(
           (select l.timezone from public.locations l
             where l.tenant_id = _tenant and l.is_active
             order by l.created_at limit 1),
           'America/New_York'))::date
$$;

revoke execute on function public.due_task_count(uuid) from public, anon;
grant execute on function public.due_task_count(uuid) to authenticated, service_role;
