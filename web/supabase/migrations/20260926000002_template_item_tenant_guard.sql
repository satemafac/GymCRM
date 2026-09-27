-- A workout row may only point at an exercise from its own workspace.
--
-- Found 2026-09-26 while adding the ability to SWAP the exercise on an existing row (Terrence:
-- "there's no functions for me to just edit block one, I would have to delete block one and
-- then redo block one"). Nothing tied `workout_template_items.exercise_id` to the row's
-- tenant: `workout_template_items_manage` checks that the CALLER is staff of the row's tenant,
-- and addTemplateItem wrote whatever exerciseId the form sent. So a crafted POST could make a
-- row reference another workspace's exercise.
--
-- Not a confidentiality leak — `exercises_select` stops anyone reading a foreign exercise
-- through the join, so the row just renders broken. It is a data-integrity hole, and the swap
-- would have been a second door into it. One trigger closes both, at the boundary, instead of
-- the same check copied into two actions where the next action to write exercise_id forgets.

create or replace function public.workout_template_items_same_tenant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.exercises e
    where e.id = new.exercise_id
      and e.tenant_id = new.tenant_id
  ) then
    raise exception 'that exercise is not in this workspace';
  end if;
  return new;
end;
$$;

-- INSERT, and UPDATE only when the exercise or the tenant actually changes — reordering a row
-- rewrites `position` on every move, and there is no reason to re-check an unchanged pair.
drop trigger if exists workout_template_items_same_tenant on public.workout_template_items;
create trigger workout_template_items_same_tenant
  before insert or update of exercise_id, tenant_id on public.workout_template_items
  for each row execute function public.workout_template_items_same_tenant();

revoke execute on function public.workout_template_items_same_tenant() from public, anon, authenticated;
