-- Renaming a workout, and copying one.
--
-- Terrence, 2026-10-04: he named a workout "At home workouts" and could not turn it into "day 1"
-- of a series — a workout could be created or deleted and nothing in between (O1). Renaming is
-- an ordinary staff UPDATE that RLS already allows; what needs the database is what a rename
-- MEANS for workouts already handed to clients, and copying.
--
-- ---------------------------------------------------------------------------------------------
-- 1. A rename reaches the client's upcoming workouts, and only those.
-- ---------------------------------------------------------------------------------------------
--
-- `workout_assignments.title` is a copy of the template's name, taken at assignment, "so the
-- client's history still reads correctly after a template is renamed or deleted". That rule is
-- right for history and wrong for the future: an assignment nobody has started still reads its
-- sets and reps live from the template, so after a rename the client would see the old name on
-- top of the new workout. So the title follows the template while the workout is `assigned`, and
-- freezes the moment it is started, finished or skipped — a workout someone did is a fact.
--
-- A trigger rather than a second statement in the action, for two reasons:
--   * It is atomic with the rename, and it holds for every path that renames a template — the
--     action today, a programme editor tomorrow — not just the one that remembered to.
--   * It must not be refused by `workout_assignments_manage`. That policy's WITH CHECK
--     (20260909000002) rejects any staff write to an assignment whose client is in-person,
--     and a client switched to in-person after being assigned still has those rows. Run as the
--     trainer, one such row would fail the whole rename. Security definer is what lets it
--     through, and it is safe because it can only copy THIS template's new name onto rows that
--     already point at this template, in its own workspace.

create or replace function public.workout_templates_sync_title()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.workout_assignments
     set title = new.name,
         updated_at = now()
   where template_id = new.id
     and tenant_id = new.tenant_id
     and status = 'assigned';
  return new;
end;
$$;

revoke execute on function public.workout_templates_sync_title() from public, anon, authenticated;

drop trigger if exists workout_templates_sync_title on public.workout_templates;
create trigger workout_templates_sync_title
  after update of name on public.workout_templates
  for each row
  when (old.name is distinct from new.name)
  execute function public.workout_templates_sync_title();

-- ---------------------------------------------------------------------------------------------
-- 2. Copying a workout, in one transaction.
-- ---------------------------------------------------------------------------------------------
--
-- "Duplicate" for the trainer today — build Day 2 from Day 1 instead of from nothing. It is
-- also the primitive Programs is built on: HubFit gives every programme day its own copy of
-- its workout (competitor-ux-notes §8a, directive 8), which is what lets week 3 carry
-- different numbers from week 1. Adding a library workout to a day, "add week after" and
-- periodisation's "next week = this week, progressed" are all this function.
--
-- One function, not two inserts from the action: a copy that dies between the template and its
-- rows would leave an empty workout in the library that looks like a real one.
--
-- SECURITY INVOKER on purpose. RLS stays the boundary: the caller must be able to read the
-- source (a trainer in another workspace gets "workout not found") and must be staff to write
-- the copy (a client's insert is refused by `workout_templates_manage`). The rows' tenant comes
-- from the source, never from an argument, and the exercise guard trigger (20260926000002)
-- still checks every copied row.

create or replace function public.copy_workout_template(_template uuid, _name text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  src    public.workout_templates%rowtype;
  new_id uuid;
begin
  select * into src from public.workout_templates where id = _template;
  if not found then
    raise exception 'workout not found' using errcode = 'P0002';
  end if;

  insert into public.workout_templates (tenant_id, name, notes, created_by)
  values (
    src.tenant_id,
    -- 120 is the name limit the app validates. "(copy)" goes on the end, so a long name loses
    -- its tail rather than the copy marker that tells the two apart.
    coalesce(nullif(btrim(_name), ''), left(src.name, 113) || ' (copy)'),
    src.notes,
    auth.uid()
  )
  returning id into new_id;

  insert into public.workout_template_items
    (tenant_id, template_id, exercise_id, position, group_label, sets, reps, weight, rest_seconds, notes)
  select i.tenant_id, new_id, i.exercise_id, i.position, i.group_label, i.sets, i.reps, i.weight,
         i.rest_seconds, i.notes
    from public.workout_template_items i
   where i.template_id = src.id;

  return new_id;
end;
$$;

-- Revoking from `public` drops the grant every role inherits, so name each caller. The service
-- role is named on purpose (CLAUDE.md, 2026-08-22): the Stripe webhook and cron run as it, and
-- programme provisioning is the obvious next caller of this function.
revoke execute on function public.copy_workout_template(uuid, text) from public, anon;
grant execute on function public.copy_workout_template(uuid, text) to authenticated, service_role;
