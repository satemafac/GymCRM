-- Nutrition, tracking only (O7).
--
-- Terrence, 2026-10-04: a client logs what they eat and sees calories, protein, carbs and fat
-- against targets HE sets per client, updating as they log. No meal slots, no meal plans, no
-- planner, no recipes ("Google is your best friend"). This is the backbone — the targets, the
-- log and the totals. Searching a food database and scanning a barcode come next and write into
-- the same log, which is why `source` already has room for them.

-- Who tracks. Until he answers the proposal's first question (who gets it?), whoever sees
-- workouts: every client except one marked in-person. One function, so his answer is one line.
create function public.has_nutrition_access(_client uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_programming_access(_client)
$$;

revoke execute on function public.has_nutrition_access(uuid) from public, anon;
grant execute on function public.has_nutrition_access(uuid) to authenticated, service_role;

-- Targets: one set per client, the same every day — training- and rest-day targets are the open
-- question §5.4. Grams of protein, carbs and fat, and calories FOLLOW from them, so the four
-- numbers on his screen and the client's can never disagree.
create table public.nutrition_goals (
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  client_id  uuid not null references public.profiles (id) on delete cascade,
  protein_g  integer not null,
  carbs_g    integer not null,
  fat_g      integer not null,
  calories   integer generated always as (4 * protein_g + 4 * carbs_g + 9 * fat_g) stored,
  set_by     uuid references public.profiles (id) on delete set null default public.current_profile_id(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, client_id),
  constraint nutrition_goals_protein check (protein_g between 0 and 1000),
  constraint nutrition_goals_carbs check (carbs_g between 0 and 2000),
  constraint nutrition_goals_fat check (fat_g between 0 and 1000),
  constraint nutrition_goals_something check (protein_g + carbs_g + fat_g > 0)
);

create trigger nutrition_goals_set_updated_at
  before update on public.nutrition_goals
  for each row execute function public.set_updated_at();

-- The log. Each row is what was eaten with its calories and macros AS LOGGED, so a later change to
-- a food, or to the database it came from, never rewrites anybody's history. Calories are stored
-- as given rather than worked out from the macros: a label's calories are the truth (fibre and
-- alcohol make 4·4·9 come out wrong), and that is what a client copies from.
create table public.food_logs (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  client_id  uuid not null references public.profiles (id) on delete cascade,
  eaten_on   date not null,
  name       text not null,
  amount     text,
  calories   integer not null,
  protein_g  numeric(6, 1) not null default 0,
  carbs_g    numeric(6, 1) not null default 0,
  fat_g      numeric(6, 1) not null default 0,
  source     text not null default 'quick',
  created_at timestamptz not null default now(),
  constraint food_logs_name check (char_length(btrim(name)) between 1 and 200),
  constraint food_logs_amount check (amount is null or char_length(amount) <= 60),
  constraint food_logs_calories check (calories between 0 and 10000),
  constraint food_logs_macros check (
    protein_g between 0 and 1000 and carbs_g between 0 and 1000 and fat_g between 0 and 1000
  ),
  constraint food_logs_source check (source in ('quick', 'usda', 'off'))
);

create index food_logs_client_day_idx on public.food_logs (tenant_id, client_id, eaten_on);

-- Both belong to a client on this workspace's roster, checked where the row is written — RLS on
-- its own would let someone with a membership elsewhere file a row under the wrong workspace.
create function public.nutrition_client_on_roster()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.tenant_members m
     where m.tenant_id = new.tenant_id
       and m.user_id = new.client_id
       and m.role = 'client'
       and m.status = 'active'
  ) then
    raise exception 'that client is not on this roster';
  end if;
  return new;
end;
$$;

revoke execute on function public.nutrition_client_on_roster() from public, anon, authenticated;

create trigger nutrition_goals_client_on_roster
  before insert or update of tenant_id, client_id on public.nutrition_goals
  for each row execute function public.nutrition_client_on_roster();
create trigger food_logs_client_on_roster
  before insert or update of tenant_id, client_id on public.food_logs
  for each row execute function public.nutrition_client_on_roster();

alter table public.nutrition_goals enable row level security;
alter table public.food_logs enable row level security;

-- Targets: the client (or the guardian of a family member) reads theirs; only staff set them.
create policy nutrition_goals_select on public.nutrition_goals for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));
create policy nutrition_goals_staff_write on public.nutrition_goals for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- The log is the client's own: they write it (while they track) and remove from it; staff read it.
create policy food_logs_select on public.food_logs for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));
create policy food_logs_insert on public.food_logs for insert to authenticated
  with check (public.manages_client(client_id) and public.has_nutrition_access(client_id));
create policy food_logs_delete on public.food_logs for delete to authenticated
  using (public.manages_client(client_id));

-- Default privileges are revoked in this project: name every role, service_role included.
grant select, insert, update, delete on public.nutrition_goals to authenticated;
grant select, insert, update, delete on public.nutrition_goals to service_role;
grant select, insert, delete on public.food_logs to authenticated;
grant select, insert, update, delete on public.food_logs to service_role;
