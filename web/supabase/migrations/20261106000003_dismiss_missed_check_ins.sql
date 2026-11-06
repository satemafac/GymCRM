-- The trainer can clear missed check-ins from the Overdue screen (O23, his email of 2026-11-05:
-- "allow clearing or deleting missed check-in notifications from the overdue screen").
--
-- Overdue tallied every missed check-in in the recent list, so a client who missed three in
-- August stayed "3 missed" on his screen however well they did after. Clearing stamps
-- `dismissed_at` rather than deleting, so the client's history stays true: a cleared one leaves
-- the Overdue tally and the client's to-do, and is still listed, as cleared. Whether a cleared
-- miss should still count against the client is his to answer; nothing is lost either way.
--
-- Staff clear through the table (check_ins_manage already lets them update their workspace's
-- check-ins). A client must not clear their own, and check_ins_update_own lets a client update
-- their row — check_ins_guard_client_update pins every column a client does not own, so the new
-- column is pinned there too. Without that line a client could wipe their own misses.

alter table public.check_ins
  add column if not exists dismissed_at timestamptz;

-- Body as last defined in 20260720000001_check_in_status_transitions.sql, plus `dismissed_at`.
create or replace function public.check_ins_guard_client_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Staff may edit freely; so may the service role and SECURITY DEFINER callers.
  if auth.uid() is null
     or public.has_tenant_role(old.tenant_id, array['owner','trainer','admin']::public.app_role[])
  then
    return new;
  end if;

  -- A client owns exactly two things: whether they have submitted, and when.
  new.tenant_id    := old.tenant_id;
  new.schedule_id  := old.schedule_id;
  new.form_id      := old.form_id;
  new.client_id    := old.client_id;
  new.title        := old.title;
  new.due_on       := old.due_on;
  new.reviewed_at  := old.reviewed_at;
  new.created_at   := old.created_at;
  new.dismissed_at := old.dismissed_at;

  -- Transitions, not states. Staying put is always fine (a no-op write, or revising
  -- submitted_at on an already-submitted check-in); the only move they may make is
  -- answering one that is still due.
  if new.status is distinct from old.status
     and not (old.status = 'pending' and new.status = 'submitted')
  then
    raise exception 'clients may only submit a check-in that is still due';
  end if;

  return new;
end;
$$;
