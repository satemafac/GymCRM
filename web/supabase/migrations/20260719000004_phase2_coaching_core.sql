-- Phase 2 — coaching core: exercise library, workout builder, actuals logging.
--
-- Shapes follow the Phase 1 conventions: every table carries tenant_id, config tables are
-- staff-managed + member-readable, and anything a client writes goes through a policy that
-- resolves identity via manages_client() so a guardian can act for a dependent.
--
-- Check-ins land in a separate migration; this one covers the library and the workout
-- loop, which is the trainer's #1 want.

-- --------------------------------------------------------------------------
-- Exercise library
-- --------------------------------------------------------------------------

create table public.exercises (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  name         text not null,
  category     text not null,
  -- A demo link the client can open mid-set. Free-form so any host works, not just YouTube.
  video_url    text,
  notes        text,
  -- Seeded rows are the trainer's curated 127; custom rows are ones they add later. Kept
  -- distinct so a future library refresh can replace seeds without touching custom work.
  is_seeded    boolean not null default false,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (tenant_id, name, category)
);

create index exercises_tenant_idx on public.exercises (tenant_id, category, name);

-- --------------------------------------------------------------------------
-- Workout templates — the trainer's reusable program
-- --------------------------------------------------------------------------

create table public.workout_templates (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  name        text not null,
  notes       text,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index workout_templates_tenant_idx on public.workout_templates (tenant_id, name);

-- One prescribed exercise within a template.
--
-- `group_label` carries the A1/A2 superset pairing the trainer already uses on paper:
-- items sharing a label are performed together, and `position` orders both the groups and
-- the items inside them. Reps and weight are text, not numbers — real prescriptions read
-- "8-10", "AMRAP" or "bodyweight", and forcing them numeric would lose the trainer's
-- intent for no benefit.
create table public.workout_template_items (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  template_id  uuid not null references public.workout_templates (id) on delete cascade,
  exercise_id  uuid not null references public.exercises (id) on delete restrict,
  position     integer not null default 0,
  group_label  text,
  sets         integer not null default 3,
  reps         text,
  weight       text,
  rest_seconds integer,
  notes        text,
  created_at   timestamptz not null default now(),
  check (sets > 0)
);

create index workout_template_items_template_idx
  on public.workout_template_items (template_id, position);

-- --------------------------------------------------------------------------
-- Assignments — a template given to a client for a day
-- --------------------------------------------------------------------------

create type public.workout_status as enum ('assigned', 'in_progress', 'completed', 'skipped');

create table public.workout_assignments (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  client_id    uuid not null references public.profiles (id) on delete cascade,
  template_id  uuid references public.workout_templates (id) on delete set null,
  -- Denormalised so the client's history still reads correctly after a template is
  -- renamed or deleted. A workout they did is a fact; the template is just where it came from.
  title        text not null,
  scheduled_on date,
  status       public.workout_status not null default 'assigned',
  completed_at timestamptz,
  client_note  text,
  trainer_note text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index workout_assignments_client_idx
  on public.workout_assignments (tenant_id, client_id, scheduled_on desc);

-- --------------------------------------------------------------------------
-- Logged sets — what the client actually did
-- --------------------------------------------------------------------------

-- One row per set performed. `client_set_id` is a client-generated identifier used for
-- idempotent upserts from the offline queue: a set logged in a basement gym and replayed
-- twice on reconnect must not become two sets.
create table public.logged_sets (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  assignment_id uuid not null references public.workout_assignments (id) on delete cascade,
  exercise_id   uuid not null references public.exercises (id) on delete restrict,
  client_set_id text not null,
  set_number    integer not null,
  reps          integer,
  weight_kg     numeric(6, 2),
  rpe           numeric(3, 1),
  completed     boolean not null default true,
  note          text,
  performed_at  timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  unique (assignment_id, client_set_id),
  check (set_number > 0)
);

create index logged_sets_assignment_idx on public.logged_sets (assignment_id, set_number);
-- Powers "last session" lookups on the client's workout screen.
create index logged_sets_history_idx
  on public.logged_sets (tenant_id, exercise_id, performed_at desc);

-- --------------------------------------------------------------------------
-- RLS
-- --------------------------------------------------------------------------

alter table public.exercises enable row level security;
alter table public.workout_templates enable row level security;
alter table public.workout_template_items enable row level security;
alter table public.workout_assignments enable row level security;
alter table public.logged_sets enable row level security;

-- Library and programs: any member of the tenant can read (a client needs the exercise
-- name and demo video); only staff can change them.
create policy exercises_select on public.exercises for select to authenticated
  using (public.is_tenant_member(tenant_id));
create policy exercises_manage on public.exercises for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy workout_templates_select on public.workout_templates for select to authenticated
  using (public.is_tenant_member(tenant_id));
create policy workout_templates_manage on public.workout_templates for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy workout_template_items_select on public.workout_template_items for select to authenticated
  using (public.is_tenant_member(tenant_id));
create policy workout_template_items_manage on public.workout_template_items for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- Assignments: the client (or their guardian) sees their own; staff see all and manage.
create policy workout_assignments_select on public.workout_assignments for select to authenticated
  using (
    public.manages_client(client_id)
    or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
  );
create policy workout_assignments_manage on public.workout_assignments for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));
-- The client marks their own workout in progress / complete and leaves a note. Scoped to
-- assignments they own, so this cannot touch anyone else's row.
create policy workout_assignments_update_own on public.workout_assignments for update to authenticated
  using (public.manages_client(client_id))
  with check (public.manages_client(client_id));

-- Logged sets: written by the client doing the work, readable by them and their trainer.
create policy logged_sets_select on public.logged_sets for select to authenticated
  using (
    exists (
      select 1 from public.workout_assignments a
      where a.id = assignment_id
        and (
          public.manages_client(a.client_id)
          or public.has_tenant_role(a.tenant_id, array['owner','trainer','admin']::public.app_role[])
        )
    )
  );
create policy logged_sets_write_own on public.logged_sets for insert to authenticated
  with check (
    exists (
      select 1 from public.workout_assignments a
      where a.id = assignment_id and public.manages_client(a.client_id)
    )
  );
create policy logged_sets_update_own on public.logged_sets for update to authenticated
  using (
    exists (
      select 1 from public.workout_assignments a
      where a.id = assignment_id and public.manages_client(a.client_id)
    )
  )
  with check (
    exists (
      select 1 from public.workout_assignments a
      where a.id = assignment_id and public.manages_client(a.client_id)
    )
  );
create policy logged_sets_delete_own on public.logged_sets for delete to authenticated
  using (
    exists (
      select 1 from public.workout_assignments a
      where a.id = assignment_id and public.manages_client(a.client_id)
    )
  );
-- Staff can correct a client's log (fixing a fat-fingered weight is a real trainer task).
create policy logged_sets_manage_staff on public.logged_sets for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- --------------------------------------------------------------------------
-- Privileges. Defaults are revoked for anon/authenticated (see 20260719000003), so every
-- new table needs its grants stated explicitly or it is unreachable.
-- --------------------------------------------------------------------------

grant select on
  public.exercises, public.workout_templates, public.workout_template_items,
  public.workout_assignments, public.logged_sets
  to authenticated;

-- Staff write these through the app with the caller's own client, gated by the policies above.
grant insert, update, delete on
  public.exercises, public.workout_templates, public.workout_template_items,
  public.workout_assignments, public.logged_sets
  to authenticated;

grant select, insert, update, delete on
  public.exercises, public.workout_templates, public.workout_template_items,
  public.workout_assignments, public.logged_sets
  to service_role;

-- --------------------------------------------------------------------------
-- Seed the tenant's library from the trainer's curated list.
-- --------------------------------------------------------------------------

-- Idempotent: safe to call for a tenant that already has a library (the unique constraint
-- on (tenant_id, name, category) makes re-seeding a no-op). Returns how many were added.
create or replace function public.seed_exercise_library(_tenant uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _added integer;
begin
  if not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;

  with seeded as (
    insert into public.exercises (tenant_id, name, category, is_seeded)
    select _tenant, s.name, s.category, true
    from (values
      ('Upper Body', 'Barbell bench press'),
      ('Upper Body', 'Incline DB bench'),
      ('Upper Body', 'SA incline bench'),
      ('Upper Body', 'Hex press'),
      ('Upper Body', 'Chest fly'),
      ('Upper Body', 'Cable delt fly'),
      ('Upper Body', 'High pull'),
      ('Upper Body', 'Hang clean'),
      ('Upper Body', 'Machine row'),
      ('Upper Body', 'SA DB row'),
      ('Upper Body', 'SA cable row'),
      ('Upper Body', 'Renegade row'),
      ('Upper Body', 'Inverted row'),
      ('Upper Body', 'Skullcrusher'),
      ('Upper Body', 'Rev skullcrusher'),
      ('Upper Body', 'Tri kickback'),
      ('Upper Body', 'Tri ext'),
      ('Upper Body', 'Push up variations'),
      ('Upper Body', 'Pull up variations'),
      ('Upper Body', 'Chin up variations'),
      ('Upper Body', 'Lat pulldown'),
      ('Upper Body', 'Preacher curls'),
      ('Upper Body', 'Concentration curl'),
      ('Upper Body', 'DB curl variation'),
      ('Upper Body', 'Shrug variation'),
      ('Upper Body', 'Front/lat raise'),
      ('Upper Body', 'ITYA'),
      ('Upper Body', 'Facepull + raise'),
      ('Upper Body', 'Shoulder press variations'),
      ('Upper Body', 'Battle rope'),
      ('Lower Body', 'Barbell squat'),
      ('Lower Body', 'Pendulum lunge'),
      ('Lower Body', 'Lateral lunge'),
      ('Lower Body', 'Walking lunge'),
      ('Lower Body', 'reverse lunge'),
      ('Lower Body', 'step up'),
      ('Lower Body', 'Step up w/ knee drive'),
      ('Lower Body', 'Step up knee drive rev lunge'),
      ('Lower Body', 'SB ham curl'),
      ('Lower Body', 'Nordic ham curl'),
      ('Lower Body', 'SL SB ham curl'),
      ('Lower Body', 'Ham curl machine (1,1,2)'),
      ('Lower Body', 'Leg ext'),
      ('Lower Body', 'Calf raise'),
      ('Lower Body', 'Squat jump'),
      ('Lower Body', 'Wall sit'),
      ('Lower Body', 'Hip adductor/abductor'),
      ('Lower Body', 'Goblet squat'),
      ('Lower Body', 'Deadlift'),
      ('Lower Body', 'RDL'),
      ('Lower Body', 'SL RDL'),
      ('Lower Body', 'B stance RDL'),
      ('Lower Body', 'Straight leg RDL'),
      ('Lower Body', 'Hammy walkouts'),
      ('Lower Body', 'Glute bridge'),
      ('Lower Body', 'Banded hip thrusts'),
      ('Lower Body', 'Split squat'),
      ('Lower Body', 'Bulg split squat complex'),
      ('Lower Body', 'Sled'),
      ('Lower Body', 'SL squat'),
      ('Core', 'Decline medball OH toss'),
      ('Core', 'Deadbug'),
      ('Core', 'Deadbug iso'),
      ('Core', 'Paloff rot variations'),
      ('Core', 'Rockies'),
      ('Core', 'Plank variations'),
      ('Core', 'Bracing'),
      ('Core', 'KB drag'),
      ('Core', 'Toe touches'),
      ('Core', 'Russian twists'),
      ('Core', 'SA farmers march'),
      ('Core', 'Farmers carry'),
      ('Core', 'KB around the world'),
      ('Core', 'Bird dog variations'),
      ('Core', '6 inches'),
      ('Core', 'Flutter kicks'),
      ('Core', 'Scissor kicks'),
      ('Core', 'Windshield wipers'),
      ('Core', 'Leg raises'),
      ('Core', 'Side bends'),
      ('Core', 'Rollouts'),
      ('Core', 'Ball crunch'),
      ('Core', 'Rev crunch'),
      ('Core', 'Woodchop'),
      ('Core', 'Bicycle crunches'),
      ('Core', 'Frog sit ups'),
      ('Core', 'Rev hyper'),
      ('Core', 'Superman'),
      ('Core', 'Plank shoulder tap'),
      ('Core', 'Copenhagen'),
      ('Cardio', 'Bike'),
      ('Cardio', 'Stairmaster'),
      ('Cardio', 'Treadmill'),
      ('Cardio', 'Sprints'),
      ('Cardio', 'Tempo runs'),
      ('Cardio', 'Redlight greenlight'),
      ('Cardio', 'Sled push'),
      ('Cardio', 'Jump rope'),
      ('Cardio', 'Burpee'),
      ('Mobility', 'World''s greatest'),
      ('Mobility', 'Wall slides'),
      ('Mobility', 'Adductor rockbacks'),
      ('Mobility', 'Cossack squats'),
      ('Mobility', '90/90'),
      ('Mobility', 'Lumbar rotations'),
      ('Mobility', 'Knee drops'),
      ('Mobility', 'Ankle rotations'),
      ('Mobility', 'Squat mobility'),
      ('Mobility', 'Cat cow'),
      ('Mobility', 'Downward dog to cobra'),
      ('Mobility', 'Pigeon'),
      ('Mobility', 'Figure 4'),
      ('Mobility', 'Thread the needle'),
      ('Mobility', 'KB windmills'),
      ('Mobility', 'Leg raise over KB'),
      ('Mobility', 'Lat leg swings'),
      ('Stability', 'Split stance iso'),
      ('Stability', 'Calf raise iso'),
      ('Stability', 'Renegade row'),
      ('Stability', 'SL stand with manipulation'),
      ('Stability', 'High plank position'),
      ('Stability', 'Heel to toe walking'),
      ('Stability', 'KB stability series'),
      ('Stability', 'SB push up'),
      ('Stability', 'SB squat'),
      ('Stability', 'SB plank'),
      ('Stability', 'Any iso')
    ) as s(category, name)
    on conflict (tenant_id, name, category) do nothing
    returning 1
  )
  select count(*) into _added from seeded;

  return _added;
end;
$$;

revoke execute on function public.seed_exercise_library(uuid) from public, anon;
grant execute on function public.seed_exercise_library(uuid) to authenticated, service_role;
