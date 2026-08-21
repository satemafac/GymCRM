-- What a programme actually contains.
--
-- Until now a `programs` row was a title, a price and a paragraph — so a buyer paid and
-- received prose. This attaches real workout templates to a programme, and provisioning turns
-- them into ordinary `workout_assignments` for the buyer.
--
-- Deliberately reuses the Phase 2 coaching engine rather than inventing a parallel notion of
-- "program content": a purchased programme then behaves exactly like coached training — the
-- player, prescribed sets and reps, offline actuals logging, the rest timer, PRs and history
-- all work on it for free. It is also what makes a programme worth paying for instead of a PDF.
--
-- Clients never read THIS table; they read the assignments it produces, which already carry
-- their own RLS. So it is staff-and-server only.

create table public.program_templates (
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  program_id  uuid not null references public.programs (id) on delete cascade,
  template_id uuid not null references public.workout_templates (id) on delete cascade,
  -- The order a buyer should work through them. Ties broken by template name.
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  primary key (program_id, template_id)
);

create index program_templates_program_idx on public.program_templates (program_id, position);

alter table public.program_templates enable row level security;

create policy program_templates_staff_select on public.program_templates
  for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

create policy program_templates_staff_write on public.program_templates
  for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

grant select, insert, update, delete on public.program_templates to authenticated;
grant select, insert, update, delete on public.program_templates to service_role;
