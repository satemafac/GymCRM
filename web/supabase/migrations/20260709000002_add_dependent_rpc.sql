-- Create a dependent (login-less athlete) and enroll them in the tenant atomically.
-- Clients cannot write tenant_members directly (members_manage is staff-only), so this
-- SECURITY DEFINER RPC is the sanctioned path: a guardian adds their own child, and a
-- trainer can add one on a client's behalf.
create or replace function public.add_dependent(
  _tenant uuid,
  _full_name text,
  _guardian uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _me uuid := public.current_profile_id();
  _g  uuid := coalesce(_guardian, public.current_profile_id());
  _new uuid;
begin
  if _me is null then raise exception 'not authenticated'; end if;
  if coalesce(btrim(_full_name), '') = '' then raise exception 'name is required'; end if;

  -- You may add a dependent for yourself, or for a client if you are staff.
  if not (
    _g = _me
    or public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[])
  ) then
    raise exception 'not allowed';
  end if;

  if not exists (
    select 1 from public.tenant_members
    where tenant_id = _tenant and user_id = _g and status = 'active'
  ) then
    raise exception 'guardian is not a member of this tenant';
  end if;

  insert into public.profiles (full_name, managed_by)
    values (btrim(_full_name), _g)
    returning id into _new;

  insert into public.tenant_members (tenant_id, user_id, role, status)
    values (_tenant, _new, 'client', 'active');

  return _new;
end;
$$;

revoke execute on function public.add_dependent(uuid, text, uuid) from public, anon;
grant execute on function public.add_dependent(uuid, text, uuid) to authenticated, service_role;
