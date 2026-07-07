-- Postgres grants EXECUTE to PUBLIC by default, which overrode the role-specific
-- revokes in 0002. Revoke PUBLIC so the explicit per-role grants (from the init +
-- harden migrations) actually govern:
--   anon          -> invitation_details only
--   authenticated -> RLS helpers + create_tenant + accept_invitation + invitation_details
--   service_role  -> everything (admin/cron)
-- Trigger functions (set_updated_at, handle_new_user) need no caller EXECUTE to fire;
-- expire_invitations runs as service_role from the cron route.

revoke execute on function public.set_updated_at() from public;
revoke execute on function public.handle_new_user() from public;
revoke execute on function public.is_tenant_member(uuid) from public;
revoke execute on function public.has_tenant_role(uuid, public.app_role[]) from public;
revoke execute on function public.shares_tenant_with(uuid) from public;
revoke execute on function public.create_tenant(text, text, jsonb) from public;
revoke execute on function public.accept_invitation(uuid) from public;
revoke execute on function public.expire_invitations() from public;
revoke execute on function public.invitation_details(uuid) from public;
