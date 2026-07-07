-- Harden Phase 0 (from Supabase security advisor):
-- 1) pin search_path on the updated_at trigger function
-- 2) tighten function EXECUTE grants — anon may only call invitation_details (the invite
--    acceptance page); trigger/cron-only functions aren't exposed via the REST API.
-- RLS helper functions keep `authenticated` EXECUTE because the policies reference them.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- anon: only the public invite-details lookup.
revoke execute on function public.set_updated_at() from anon;
revoke execute on function public.handle_new_user() from anon;
revoke execute on function public.is_tenant_member(uuid) from anon;
revoke execute on function public.has_tenant_role(uuid, public.app_role[]) from anon;
revoke execute on function public.shares_tenant_with(uuid) from anon;
revoke execute on function public.create_tenant(text, text, jsonb) from anon;
revoke execute on function public.accept_invitation(uuid) from anon;
revoke execute on function public.expire_invitations() from anon;

-- trigger/cron-only functions: not called directly by signed-in users.
revoke execute on function public.set_updated_at() from authenticated;
revoke execute on function public.handle_new_user() from authenticated;
revoke execute on function public.expire_invitations() from authenticated;
