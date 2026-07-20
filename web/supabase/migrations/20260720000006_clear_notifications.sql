-- Let a user clear their own notifications.
--
-- `authenticated` holds SELECT-only on notifications (writes are server-authored), so a
-- delete has to go through a SECURITY DEFINER RPC — the same shape as
-- mark_notifications_read, and scoped identically: the caller's own notifications, plus
-- their dependents'. _ids null clears everything they can see; a specific list dismisses
-- just those. Returns how many were removed.
--
-- Deleting is the right model here: a notification is a nudge, not a record of truth — the
-- booking, order or check-in it points at persists independently. Clearing the feed loses
-- nothing that matters.
create or replace function public.clear_notifications(_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _me uuid := public.current_profile_id();
  _n  integer;
begin
  if _me is null then
    raise exception 'not authenticated';
  end if;

  delete from public.notifications n
   where (n.recipient_id = _me or public.manages_client(n.recipient_id))
     and (_ids is null or n.id = any (_ids));

  get diagnostics _n = row_count;
  return _n;
end;
$$;

revoke execute on function public.clear_notifications(uuid[]) from public, anon;
grant execute on function public.clear_notifications(uuid[]) to authenticated, service_role;
