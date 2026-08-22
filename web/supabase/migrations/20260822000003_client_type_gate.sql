-- Client type becomes real: the trainer owns it, and it gates programming.
--
-- `client_type ('in_person','virtual','hybrid')` has been on profiles since Phase 0 and has
-- been decorative the whole time — the CLIENT picked it themselves in onboarding ("How do you
-- train with your coach?"), the trainer could only read it back as a chip, and nothing
-- anywhere branched on it. The trainer wants the opposite: he sets it, and in-person clients
-- don't get the programming, which is sold separately.
--
-- Two things follow from "it decides access to something people pay for":
--   1. a client must not be able to set it, and moving the UI is not enough — profiles_update_self
--      lets them write any column on their own row, so the guard has to be in the database
--   2. hiding a tab is not gating. workout_templates_select and workout_template_items_select
--      were `is_tenant_member(tenant_id)`, so EVERY client of the tenant could read EVERY
--      template and its prescribed sets, assigned to them or not. That is a pre-existing leak
--      this ask happens to expose, and it has to close for the gate to mean anything.

-- ---------------------------------------------------------------------------
-- 1. Only staff may change a client's type
-- ---------------------------------------------------------------------------

create or replace function public.profiles_guard_client_type()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.client_type is distinct from old.client_type then
    -- A null uid is the service role or one of our own SECURITY DEFINER functions — the
    -- Stripe webhook promotes a buyer this way. Everything with a JWT must be staff who
    -- share a tenant with the target.
    if auth.uid() is not null and not exists (
      select 1
      from public.tenant_members me
      join public.tenant_members them on them.tenant_id = me.tenant_id
      where me.user_id = public.current_profile_id()
        and me.status = 'active'
        and me.role in ('owner','trainer','admin')
        and them.user_id = new.id
        and them.status = 'active'
    ) then
      raise exception 'client type is set by your trainer'
        using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;

-- Fires before profiles_set_updated_at ('g' < 's'); they touch different columns.
drop trigger if exists profiles_guard_client_type on public.profiles;
create trigger profiles_guard_client_type
  before update on public.profiles
  for each row execute function public.profiles_guard_client_type();

revoke execute on function public.profiles_guard_client_type() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. The access rule, in one function
-- ---------------------------------------------------------------------------

-- Everyone has programming access unless they are EXPLICITLY marked in_person.
--
-- Null means access, deliberately, and two groups depend on it: every existing client (the
-- column has never been reliably filled), and storefront buyers, who are provisioned by
-- program-fulfill.ts with no client type at all. Failing open means the gate only bites once
-- the trainer has actually decided someone is in-person, rather than silently stripping
-- access from people who already had it the moment this migration lands.
create or replace function public.has_programming_access(_client uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.client_type is distinct from 'in_person'::public.client_type
       from public.profiles p where p.id = _client),
    true
  );
$$;

revoke execute on function public.has_programming_access(uuid) from public, anon;
grant execute on function public.has_programming_access(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Assignments respect it — except anything bought
-- ---------------------------------------------------------------------------

-- `program_id is not null` is the escape hatch, and it is not a loophole: buying a program is
-- a permanent claim on reading it (the same reasoning as programs_purchased_select in
-- 20260816000005). An in-person client who buys a program off the storefront gets exactly
-- what they paid for and nothing else.
drop policy if exists workout_assignments_select on public.workout_assignments;
create policy workout_assignments_select on public.workout_assignments for select to authenticated
  using (
    public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
    or (
      public.manages_client(client_id)
      and (public.has_programming_access(client_id) or program_id is not null)
    )
  );

-- ---------------------------------------------------------------------------
-- 4. Templates are readable only if something assigned to you points at them
-- ---------------------------------------------------------------------------

-- The old rule was `is_tenant_member(tenant_id)`, justified in the Phase 2 migration as "a
-- client needs the exercise name and demo video". True, but it granted the whole library:
-- every other client's prescriptions, every draft, every programme the trainer sells.
--
-- The exists-clause repeats the assignment rule rather than leaning on the policy above,
-- because a policy's own USING clause is not re-applied to tables it references.
drop policy if exists workout_templates_select on public.workout_templates;
create policy workout_templates_select on public.workout_templates for select to authenticated
  using (
    public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
    or exists (
      select 1
      from public.workout_assignments a
      where a.template_id = public.workout_templates.id
        and public.manages_client(a.client_id)
        and (public.has_programming_access(a.client_id) or a.program_id is not null)
    )
  );

drop policy if exists workout_template_items_select on public.workout_template_items;
create policy workout_template_items_select on public.workout_template_items for select to authenticated
  using (
    public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
    or exists (
      select 1
      from public.workout_assignments a
      where a.template_id = public.workout_template_items.template_id
        and public.manages_client(a.client_id)
        and (public.has_programming_access(a.client_id) or a.program_id is not null)
    )
  );

-- Deliberately NOT narrowed: `exercises`. It stays readable to every tenant member because
-- an exercise row is a name, a category and a muscle map — a catalogue, not the trainer's
-- work. The prescriptions are the paid artefact and those are covered above. Narrowing it
-- would also break a guardian reading on behalf of a dependent whose type differs from
-- their own, for no real gain.

-- ---------------------------------------------------------------------------
-- 5. Selling the upgrade
-- ---------------------------------------------------------------------------

-- A package or subscription that grants programming access when it is paid for. The trainer
-- can also just flip the type by hand on the roster; this is the self-serve version of the
-- same decision, so an in-person client can buy their way in without him being involved.
alter table public.packages
  add column if not exists grants_programming boolean not null default false;

comment on column public.packages.grants_programming is
  'When paid, promotes an in_person buyer to hybrid. Never demotes — cancelling should not '
  'silently strip programming; that stays the trainer''s call.';
