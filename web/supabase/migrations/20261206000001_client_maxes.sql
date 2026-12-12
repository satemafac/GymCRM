-- A client's maxes, entered by the trainer: his spreadsheet's "Current maxes", in the app.
--
-- His email of 2026-12-02 asked the sheet to work a program's loads out from the maxes on a client's
-- Overview ("a 225 lb max bench … the load column should automatically calculate the appropriate
-- percentage of 225 for that phase"). The app already turns a row's % of max into pounds, but only
-- from the client's own logged sets (estimated_maxes, 20261119000001), so a new online client sees
-- "75% of max" with no weight until they have trained a while. Now the trainer can say what the max
-- is, and the app works from his number.
--
-- One max per client per lift, as on his sheet: saving it again replaces it. Stored in kg like every
-- weight in the database; the screens read and write pounds.

create table public.client_maxes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  max_kg numeric(6,2) not null constraint client_maxes_max_kg_check check (max_kg > 0 and max_kg <= 600),
  tested_on date,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint client_maxes_one_per_lift unique (tenant_id, client_id, exercise_id)
);
create index client_maxes_client_idx on public.client_maxes (tenant_id, client_id);

-- The lift must be this workspace's and the client on its roster: a max on someone else's exercise,
-- or for someone who isn't a client here, is a number in the wrong place.
create function public.client_maxes_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.exercises e where e.id = new.exercise_id and e.tenant_id = new.tenant_id) then
    raise exception 'That exercise is not this workspace''s.';
  end if;
  if not exists (
    select 1 from public.tenant_members m
     where m.tenant_id = new.tenant_id and m.user_id = new.client_id and m.role = 'client' and m.status = 'active'
  ) then
    raise exception 'That client is not on this roster.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger client_maxes_check
  before insert or update on public.client_maxes
  for each row execute function public.client_maxes_check();

alter table public.client_maxes enable row level security;

-- Staff read and write their workspace's; a client (or the guardian of a family member) reads their
-- own, because their loads are worked out from them. Only staff set a max.
create policy client_maxes_select on public.client_maxes for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
         or public.manages_client(client_id));
create policy client_maxes_insert on public.client_maxes for insert to authenticated
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));
create policy client_maxes_update on public.client_maxes for update to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));
create policy client_maxes_delete on public.client_maxes for delete to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- Default privileges are revoked in this project: name every role, service_role included.
grant select, insert, update, delete on public.client_maxes to authenticated;
grant all on public.client_maxes to service_role;

-- ---------------------------------------------------------------------------
-- The max a % is a percentage OF: his number when he has entered one, otherwise the client's best
-- Epley estimate from the last 90 days' working sets (20261119000001, unchanged). His wins even when
-- the logged estimate is higher: it is the number he tested and wrote the program against, as on his
-- sheet, and he changes it when he retests. Same signature and columns, so every caller and grant
-- stands. SECURITY INVOKER: RLS decides whose maxes and sets are read.
-- ---------------------------------------------------------------------------
create or replace function public.estimated_maxes(
  _tenant uuid,
  _client uuid,
  _exercises uuid[],
  _exclude_assignment uuid default null
)
returns table (exercise_id uuid, max_kg numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with entered as (
    select m.exercise_id, m.max_kg
      from public.client_maxes m
     where m.tenant_id = _tenant
       and m.client_id = _client
       and m.exercise_id = any (_exercises)
  ),
  logged as (
    select s.exercise_id,
           round(max(case when s.reps = 1 then s.weight_kg
                          else s.weight_kg * (1 + s.reps / 30.0) end), 2) as max_kg
      from public.logged_sets s
      join public.workout_assignments a on a.id = s.assignment_id
     where s.tenant_id = _tenant
       and a.client_id = _client
       and s.exercise_id = any (_exercises)
       and s.completed
       and s.set_type <> 'warmup'
       and s.weight_kg > 0
       and s.reps >= 1
       and s.performed_at >= now() - interval '90 days'
       and s.assignment_id is distinct from _exclude_assignment
     group by s.exercise_id
  )
  select coalesce(e.exercise_id, l.exercise_id), coalesce(e.max_kg, l.max_kg)
    from entered e
    full join logged l on l.exercise_id = e.exercise_id;
$$;
