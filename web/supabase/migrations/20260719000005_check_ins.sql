-- Phase 2 — check-ins: trainer-defined forms, recurring schedules, client submissions,
-- and a two-way timeline. This is the client's ranked #1 want (PRD §3.4).
--
-- Shape notes:
--   * Questions are rows, not a JSON blob, so a form can be reordered and edited without
--     rewriting history — and there is deliberately NO cap on how many (Trainerize's
--     10-question limit is a thing we beat).
--   * A check-in INSTANCE is materialised per due date. Compliance and "missed" only mean
--     something if the thing that was never submitted still exists as a row.
--   * Answers keep the question's prompt and type denormalised. A trainer editing a form
--     next month must not rewrite what a client answered last month.

-- --------------------------------------------------------------------------
-- Forms and questions
-- --------------------------------------------------------------------------

-- Safe inside this transaction because nothing here INSERTS a notification using the new
-- values — Postgres only rejects an added enum value that is also used before commit.
alter type public.notification_type add value if not exists 'check_in_submitted';
alter type public.notification_type add value if not exists 'check_in_reply';
alter type public.notification_type add value if not exists 'check_in_due';

create type public.check_in_question_type as enum ('text', 'number', 'scale', 'yes_no', 'photo');
create type public.check_in_status as enum ('pending', 'submitted', 'reviewed', 'missed');

create table public.check_in_forms (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  name        text not null,
  description text,
  is_active   boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index check_in_forms_tenant_idx on public.check_in_forms (tenant_id, name);

create table public.check_in_questions (
  id        uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  form_id   uuid not null references public.check_in_forms (id) on delete cascade,
  position  integer not null default 0,
  prompt    text not null,
  type      public.check_in_question_type not null default 'text',
  required  boolean not null default false,
  -- Bounds for scale/number, e.g. {"min":1,"max":10,"unit":"kg"}. Loose on purpose: the
  -- shape differs per type and none of it is a security boundary.
  config    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index check_in_questions_form_idx on public.check_in_questions (form_id, position);

-- --------------------------------------------------------------------------
-- Schedules — "this form, this client, every Mon and Thu"
-- --------------------------------------------------------------------------

create table public.check_in_schedules (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  form_id    uuid not null references public.check_in_forms (id) on delete cascade,
  client_id  uuid not null references public.profiles (id) on delete cascade,
  -- 0 = Sunday, matching extract(dow). Empty means one-off, driven by starts_on alone.
  weekdays   smallint[] not null default '{}',
  starts_on  date not null default current_date,
  ends_on    date,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  unique (form_id, client_id)
);

create index check_in_schedules_client_idx
  on public.check_in_schedules (tenant_id, client_id, is_active);

-- --------------------------------------------------------------------------
-- Instances, answers, and the timeline
-- --------------------------------------------------------------------------

create table public.check_ins (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  -- Both parents are SET NULL, not CASCADE. A submitted check-in is a fact about what a
  -- client reported on a day; deleting the form it came from must not erase it. `title` is
  -- denormalised here and `prompt`/`type` on each answer, so the history still reads
  -- correctly with no form attached — it just stops being fillable, which is right.
  schedule_id  uuid references public.check_in_schedules (id) on delete set null,
  form_id      uuid references public.check_in_forms (id) on delete set null,
  client_id    uuid not null references public.profiles (id) on delete cascade,
  title        text not null,
  due_on       date not null,
  status       public.check_in_status not null default 'pending',
  submitted_at timestamptz,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  -- One instance per client per form per day. This is also what makes materialisation
  -- idempotent: re-running the generator can never double up.
  unique (client_id, form_id, due_on)
);

create index check_ins_client_idx on public.check_ins (tenant_id, client_id, due_on desc);
create index check_ins_due_idx on public.check_ins (tenant_id, status, due_on);

create table public.check_in_answers (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  check_in_id  uuid not null references public.check_ins (id) on delete cascade,
  question_id  uuid references public.check_in_questions (id) on delete set null,
  -- Denormalised so an answer still reads correctly after the form is edited.
  prompt       text not null,
  type         public.check_in_question_type not null,
  position     integer not null default 0,
  text_value   text,
  number_value numeric(10, 2),
  bool_value   boolean,
  -- Storage object path in the check-in-photos bucket, not a public URL.
  photo_path   text,
  created_at   timestamptz not null default now(),
  unique (check_in_id, question_id)
);

create index check_in_answers_check_in_idx on public.check_in_answers (check_in_id, position);

-- The two-way thread. Trainer replies and client follow-ups are the same kind of thing,
-- distinguished by who wrote them — which is what "not buried in a chat" needs.
create table public.check_in_messages (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  check_in_id uuid not null references public.check_ins (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  body        text not null,
  created_at  timestamptz not null default now()
);

create index check_in_messages_thread_idx on public.check_in_messages (check_in_id, created_at);

-- --------------------------------------------------------------------------
-- RLS
-- --------------------------------------------------------------------------

alter table public.check_in_forms enable row level security;
alter table public.check_in_questions enable row level security;
alter table public.check_in_schedules enable row level security;
alter table public.check_ins enable row level security;
alter table public.check_in_answers enable row level security;
alter table public.check_in_messages enable row level security;

-- Forms and questions: any member reads (a client must see the questions to answer them);
-- only staff author them.
create policy check_in_forms_select on public.check_in_forms for select to authenticated
  using (public.is_tenant_member(tenant_id));
create policy check_in_forms_manage on public.check_in_forms for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

create policy check_in_questions_select on public.check_in_questions for select to authenticated
  using (public.is_tenant_member(tenant_id));
create policy check_in_questions_manage on public.check_in_questions for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- Schedules: the client sees their own cadence; staff set it.
create policy check_in_schedules_select on public.check_in_schedules for select to authenticated
  using (
    public.manages_client(client_id)
    or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
  );
create policy check_in_schedules_manage on public.check_in_schedules for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- Instances: the client (or guardian) sees their own, staff see all.
create policy check_ins_select on public.check_ins for select to authenticated
  using (
    public.manages_client(client_id)
    or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
  );
create policy check_ins_manage on public.check_ins for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));
-- The client submits their own. Scoped to instances they own, so this cannot touch anyone
-- else's row.
create policy check_ins_update_own on public.check_ins for update to authenticated
  using (public.manages_client(client_id))
  with check (public.manages_client(client_id));

-- RLS is row-level, not column-level: the policy above says WHICH rows a client may
-- update, not WHICH COLUMNS. Without this trigger a client could set their own check-in to
-- 'reviewed' (silently removing themselves from the trainer's reply queue) or push `due_on`
-- into the future to dodge the missed sweep. Compliance is the product here, so the subject
-- being measured must not be able to edit the measurement.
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

  -- 'reviewed' is the trainer's word, not the client's.
  if new.status not in ('pending', 'submitted') then
    raise exception 'clients may only submit a check-in';
  end if;

  return new;
end;
$$;

create trigger check_ins_guard_client_update
  before update on public.check_ins
  for each row execute function public.check_ins_guard_client_update();

-- Answers: written by whoever owns the check-in, readable by them and their trainer.
create policy check_in_answers_select on public.check_in_answers for select to authenticated
  using (
    exists (
      select 1 from public.check_ins c
      where c.id = check_in_id
        and (
          public.manages_client(c.client_id)
          or public.has_tenant_role(c.tenant_id, array['owner','trainer','admin']::public.app_role[])
        )
    )
  );
create policy check_in_answers_write_own on public.check_in_answers for insert to authenticated
  with check (
    exists (
      select 1 from public.check_ins c
      where c.id = check_in_id and public.manages_client(c.client_id)
    )
  );
create policy check_in_answers_update_own on public.check_in_answers for update to authenticated
  using (
    exists (
      select 1 from public.check_ins c
      where c.id = check_in_id and public.manages_client(c.client_id)
    )
  )
  with check (
    exists (
      select 1 from public.check_ins c
      where c.id = check_in_id and public.manages_client(c.client_id)
    )
  );
create policy check_in_answers_manage_staff on public.check_in_answers for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- Thread: both sides read the whole thread; you may only post AS yourself, and only on a
-- check-in you are party to.
create policy check_in_messages_select on public.check_in_messages for select to authenticated
  using (
    exists (
      select 1 from public.check_ins c
      where c.id = check_in_id
        and (
          public.manages_client(c.client_id)
          or public.has_tenant_role(c.tenant_id, array['owner','trainer','admin']::public.app_role[])
        )
    )
  );
create policy check_in_messages_insert on public.check_in_messages for insert to authenticated
  with check (
    public.manages_client(author_id)
    and exists (
      select 1 from public.check_ins c
      where c.id = check_in_id
        and (
          public.manages_client(c.client_id)
          or public.has_tenant_role(c.tenant_id, array['owner','trainer','admin']::public.app_role[])
        )
    )
  );
-- Editing your own words is fine; rewriting the other party's is not.
--
-- The thread-membership clause is repeated from the insert policy deliberately. Checking
-- authorship alone would let an author post on their own thread and then UPDATE the row's
-- check_in_id onto someone else's check-in — laundering a message past the insert policy
-- and into a stranger's timeline.
create policy check_in_messages_update_own on public.check_in_messages for update to authenticated
  using (public.manages_client(author_id))
  with check (
    public.manages_client(author_id)
    and exists (
      select 1 from public.check_ins c
      where c.id = check_in_id
        and (
          public.manages_client(c.client_id)
          or public.has_tenant_role(c.tenant_id, array['owner','trainer','admin']::public.app_role[])
        )
    )
  );
create policy check_in_messages_delete_own on public.check_in_messages for delete to authenticated
  using (public.manages_client(author_id));

-- --------------------------------------------------------------------------
-- Photo storage
-- --------------------------------------------------------------------------

-- Private bucket: progress photos are the most sensitive thing in the app. Reads go
-- through signed URLs minted server-side, never a public path.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'check-in-photos',
  'check-in-photos',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do nothing;

-- Objects are keyed <tenant_id>/<client_id>/<check_in_id>/<question_id>. The client_id
-- segment is what the policies check, so a client can never read another client's photos
-- even inside their own tenant.
-- BOTH segments are checked. Validating only the client segment would let someone upload
-- into another tenant's namespace under their own client id — the file lands where that
-- tenant's staff can read it, which is attacker-controlled content in someone else's data.
create policy check_in_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'check-in-photos'
    and public.is_tenant_member((storage.foldername(name))[1]::uuid)
    and public.manages_client((storage.foldername(name))[2]::uuid)
  );

-- Retaking a progress photo overwrites the object, and an overwrite is an UPDATE on
-- storage.objects — without this policy the upload path (which passes upsert: true) fails
-- with an RLS violation the second time a client answers the same photo question.
create policy check_in_photos_update on storage.objects for update to authenticated
  using (
    bucket_id = 'check-in-photos'
    and public.manages_client((storage.foldername(name))[2]::uuid)
  )
  with check (
    bucket_id = 'check-in-photos'
    and public.is_tenant_member((storage.foldername(name))[1]::uuid)
    and public.manages_client((storage.foldername(name))[2]::uuid)
  );

create policy check_in_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'check-in-photos'
    and (
      public.manages_client((storage.foldername(name))[2]::uuid)
      or public.has_tenant_role(
        (storage.foldername(name))[1]::uuid,
        array['owner','trainer','admin']::public.app_role[]
      )
    )
  );

create policy check_in_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'check-in-photos'
    and public.manages_client((storage.foldername(name))[2]::uuid)
  );

-- --------------------------------------------------------------------------
-- Privileges. Defaults are revoked for anon/authenticated (see 20260719000003).
-- --------------------------------------------------------------------------

grant select on
  public.check_in_forms, public.check_in_questions, public.check_in_schedules,
  public.check_ins, public.check_in_answers, public.check_in_messages
  to authenticated;

grant insert, update, delete on
  public.check_in_forms, public.check_in_questions, public.check_in_schedules,
  public.check_ins, public.check_in_answers, public.check_in_messages
  to authenticated;

grant select, insert, update, delete on
  public.check_in_forms, public.check_in_questions, public.check_in_schedules,
  public.check_ins, public.check_in_answers, public.check_in_messages
  to service_role;

-- --------------------------------------------------------------------------
-- Materialisation — turn schedules into dated instances
-- --------------------------------------------------------------------------

-- Create any missing check-in rows for active schedules from today through _through, and
-- flag anything still pending past its due date as missed.
--
-- SECURITY DEFINER because the daily cron runs with no user session, and because the
-- generated rows must exist regardless of who happens to open the app first. The tenant is
-- an explicit argument rather than derived from auth.uid(), so it never depends on a caller.
--
-- "Today" is the tenant's local date, NOT current_date. Supabase runs in UTC, so for an
-- Eastern studio current_date rolls over at 8pm local — which would mark that evening's
-- check-in missed while the client was still sitting down to fill it in. Resolving the
-- timezone inside the function means neither the cron nor the app can get it wrong.
create or replace function public.materialize_check_ins(_tenant uuid, _through date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _added   integer := 0;
  _tz      text;
  _today   date;
  _horizon date;
begin
  -- SECURITY DEFINER means this runs as the owner, so it MUST check the caller itself —
  -- the tenant arrives as an argument and RLS is bypassed inside the body. Without this a
  -- signed-in client could materialise rows into any tenant whose id they knew.
  --
  -- auth.uid() is null for the service-role client, which is how the nightly cron runs
  -- with no user session; that path is already authenticated by CRON_SECRET at the edge.
  if auth.uid() is not null
     and not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[])
  then
    raise exception 'not allowed';
  end if;

  select l.timezone into _tz
  from public.locations l
  where l.tenant_id = _tenant and l.is_active
  order by l.created_at
  limit 1;

  _today := (now() at time zone coalesce(_tz, 'America/New_York'))::date;
  -- Clamped regardless of caller. _through is a convenience for tests and backfills, not a
  -- licence to generate years of rows in one call.
  _horizon := least(coalesce(_through, _today + 14), _today + 90);

  with generated as (
    insert into public.check_ins (tenant_id, schedule_id, form_id, client_id, title, due_on)
    select
      s.tenant_id,
      s.id,
      s.form_id,
      s.client_id,
      f.name,
      d::date
    from public.check_in_schedules s
    join public.check_in_forms f on f.id = s.form_id
    cross join lateral generate_series(
      greatest(s.starts_on, _today),
      least(_horizon, coalesce(s.ends_on, _horizon)),
      interval '1 day'
    ) as d
    where s.tenant_id = _tenant
      and s.is_active
      and f.is_active
      -- An empty weekday set means a one-off, due on its start date only.
      and (
        cardinality(s.weekdays) = 0 and d::date = s.starts_on
        or extract(dow from d)::smallint = any (s.weekdays)
      )
    on conflict (client_id, form_id, due_on) do nothing
    returning 1
  )
  select count(*) into _added from generated;

  -- Past due and never submitted. Only 'pending' moves: a submitted or reviewed check-in
  -- is finished business and must not be relabelled.
  update public.check_ins
  set status = 'missed'
  where tenant_id = _tenant
    and status = 'pending'
    and due_on < _today;

  return _added;
end;
$$;

revoke execute on function public.materialize_check_ins(uuid, date) from public, anon;
grant execute on function public.materialize_check_ins(uuid, date) to authenticated, service_role;
