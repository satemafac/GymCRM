-- Let staff moderate a check-in thread.
--
-- The GRANT block already gave `authenticated` UPDATE and DELETE on check_in_messages, but
-- the only policies were *_own — so a trainer could read an abusive or mistaken message in
-- their own tenant's thread and had no way to remove it. Grant without policy denies, so
-- this was a missing capability rather than a hole, but the grant implied otherwise.
--
-- Scoped to the tenant, not to the thread's client: a trainer moderates their own gym.
create policy check_in_messages_update_staff on public.check_in_messages
  for update to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy check_in_messages_delete_staff on public.check_in_messages
  for delete to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));
