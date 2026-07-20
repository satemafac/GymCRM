-- Freeze the check-in status machine against the client who is being measured.
--
-- 20260719000005 added check_ins_guard_client_update, which stops a client editing columns
-- they don't own (due_on, reviewed_at, …) and rejects them setting 'reviewed' directly.
-- It was not enough. It allowed any status in ('pending','submitted'), so a client could
-- launder a missed check-in clean:
--
--     missed  ->  pending  ->  submitted
--
-- and the nightly sweep never undoes it, because the sweep only touches rows that are
-- still 'pending'. The result is a permanent, silent rewrite of the compliance record —
-- which is the single number this whole feature exists to produce.
--
-- The rule is now a transition whitelist rather than a state whitelist: a client may move
-- pending -> submitted, and may re-submit to revise. Nothing else. 'missed' is terminal for
-- them. Staff still edit freely (a trainer reopening a check-in is a legitimate act).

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
  new.tenant_id   := old.tenant_id;
  new.schedule_id := old.schedule_id;
  new.form_id     := old.form_id;
  new.client_id   := old.client_id;
  new.title       := old.title;
  new.due_on      := old.due_on;
  new.reviewed_at := old.reviewed_at;
  new.created_at  := old.created_at;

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
