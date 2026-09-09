-- In-person clients: close the write side of the programming gate.
--
-- 20260822000003 put has_programming_access into the SELECT policies on
-- workout_assignments, workout_templates and workout_template_items, so an in-person client
-- reads nothing. It never touched the write side, so a trainer could still CREATE an
-- assignment for them — landing a row in a table its only intended reader is forbidden to
-- see. Nothing errored, nothing warned; the trainer believed the client had a workout and
-- the client's app showed no Workouts tab at all.
--
-- Terrence found this himself on the 2026-09-07 call, watching his own gate work:
-- "I think if the in-person can't see the workout, you can't assign them workouts. I think
-- currently you can. I think something I might have to fix."
--
-- The UI disables the control too, but the UI is not a boundary — this is.

-- `for all`, so the WITH CHECK covers inserts AND staff updates: moving an existing
-- assignment onto an in-person client is the same mistake arriving by a different route.
--
-- `program_id is not null` is carried over verbatim from the select policy so the two
-- cannot drift. Buying a programme is a permanent claim on reading it, so an in-person
-- client who bought one off the storefront keeps exactly what they paid for. Those rows are
-- written by the Stripe webhook with the service role and bypass RLS anyway; the clause is
-- here so the policy states the rule rather than relying on who happens to call it.
drop policy if exists workout_assignments_manage on public.workout_assignments;
create policy workout_assignments_manage on public.workout_assignments for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (
    public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
    and (public.has_programming_access(client_id) or program_id is not null)
  );
