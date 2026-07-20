-- Derive tenant_id on client-writable child rows from their parent, instead of trusting
-- what the client sent.
--
-- The write policies on check_in_answers, check_in_messages and logged_sets all authorise
-- via the PARENT row (do you manage the client this check-in / assignment belongs to?) and
-- never constrain the tenant_id column itself. So a client could write a perfectly
-- legitimate answer to their own check-in while stamping it with ANOTHER REAL tenant's id:
--
--   insert into check_in_answers (tenant_id, check_in_id, …)
--   values ('<some-other-gym>', '<my-own-check-in>', …)   -- accepted
--
-- That row then satisfies the staff policies of the *other* gym, which key off tenant_id
-- (has_tenant_role(tenant_id, …)) — so a stranger's trainers can read and edit it. It also
-- silently corrupts a column every other query treats as a tenant boundary.
--
-- Verified against all three tables before writing this. A policy predicate would work, but
-- a trigger is better here: it cannot be forgotten by whoever adds the next policy, and it
-- makes the column authoritative rather than merely checked.

create or replace function public.set_tenant_from_check_in()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select c.tenant_id into new.tenant_id
  from public.check_ins c
  where c.id = new.check_in_id;

  if new.tenant_id is null then
    raise exception 'check-in not found';
  end if;

  return new;
end;
$$;

create or replace function public.set_tenant_from_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select a.tenant_id into new.tenant_id
  from public.workout_assignments a
  where a.id = new.assignment_id;

  if new.tenant_id is null then
    raise exception 'workout not found';
  end if;

  return new;
end;
$$;

drop trigger if exists check_in_answers_set_tenant on public.check_in_answers;
create trigger check_in_answers_set_tenant
  before insert or update on public.check_in_answers
  for each row execute function public.set_tenant_from_check_in();

drop trigger if exists check_in_messages_set_tenant on public.check_in_messages;
create trigger check_in_messages_set_tenant
  before insert or update on public.check_in_messages
  for each row execute function public.set_tenant_from_check_in();

drop trigger if exists logged_sets_set_tenant on public.logged_sets;
create trigger logged_sets_set_tenant
  before insert or update on public.logged_sets
  for each row execute function public.set_tenant_from_assignment();

-- Repair anything already written with a mismatched tenant. Expected to be a no-op in
-- production (the app has always sent the correct value), but the column is a security
-- boundary and must not be assumed clean.
update public.check_in_answers a
set tenant_id = c.tenant_id
from public.check_ins c
where c.id = a.check_in_id and a.tenant_id is distinct from c.tenant_id;

update public.check_in_messages m
set tenant_id = c.tenant_id
from public.check_ins c
where c.id = m.check_in_id and m.tenant_id is distinct from c.tenant_id;

update public.logged_sets s
set tenant_id = a.tenant_id
from public.workout_assignments a
where a.id = s.assignment_id and s.tenant_id is distinct from a.tenant_id;
