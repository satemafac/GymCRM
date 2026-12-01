-- Suggested demo videos (O17). He will not film ~600 demos soon and asked for the app to find
-- relevant YouTube clips meanwhile (2026-10-24); on 2026-11-12 he named six channels to take them
-- from, embedded only, matched to his exercises by name. Nothing is attached until he has watched
-- it and accepted it: a wrong demo teaches the wrong movement under his name.
--
--   video_sources — the channels clips come from. A row with no tenant is everyone's (his six,
--     seeded below); a row with a tenant is that studio's own channel (step 2, when his link
--     arrives). Written by the service role: the cron fills in the channel id and reads uploads.
--   youtube_videos — the channels' uploads: id, title, length, upright or not. Public YouTube
--     data, written only by the service role (lib/video-sync.ts, which takes it through the
--     parsers in lib/youtube.ts), readable by anyone signed in who can see its channel.
--   exercise_video_suggestions — a clip offered for an exercise. Made by the cron (the matching
--     is lib/video-match.ts), decided by staff: accepted, turned down ("another"), or dismissed
--     with the rest of that exercise's ("skip for now"). One row per exercise and video, ever, so
--     a turned-down clip is never offered again.
--
-- Accepting fills a BLANK video only: his own video always wins, even one added while the
-- suggestion was waiting. Reads that list a whole workspace return one jsonb value (the 1000-row
-- cap; CLAUDE.md).

create table public.video_sources (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid references public.tenants (id) on delete cascade,
  handle           text not null constraint video_sources_handle check (handle ~ '^@[A-Za-z0-9._-]{3,30}$'),
  label            text not null constraint video_sources_label check (length(btrim(label)) between 1 and 80),
  prefers          text[] not null default '{}'
                   constraint video_sources_prefers check (prefers <@ array['barbell', 'free-weight', 'machine', 'bodyweight', 'mobility']::text[]),
  channel_id       text,
  uploads_playlist text,
  -- The first full read of a channel takes several runs; this is where the last one stopped.
  backfill_token   text,
  backfilled_at    timestamptz,
  synced_at        timestamptz,
  last_error       text,
  created_at       timestamptz not null default now(),
  constraint video_sources_once unique nulls not distinct (tenant_id, handle)
);

create table public.youtube_videos (
  id               text primary key constraint youtube_videos_id check (id ~ '^[A-Za-z0-9_-]{11}$'),
  source_id        uuid not null references public.video_sources (id) on delete cascade,
  title            text not null constraint youtube_videos_title check (length(title) between 1 and 300),
  published_at     timestamptz,
  duration_seconds integer constraint youtube_videos_duration check (duration_seconds >= 0),
  portrait         boolean not null default false,
  embeddable       boolean not null default true,
  restricted       boolean not null default false,
  fetched_at       timestamptz not null default now()
);
create index youtube_videos_source_idx on public.youtube_videos (source_id);

create table public.exercise_video_suggestions (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  video_id    text not null references public.youtube_videos (id) on delete cascade,
  rank        smallint not null constraint exercise_video_suggestions_rank check (rank between 1 and 20),
  score       numeric(5, 3) not null,
  status      text not null default 'pending'
              constraint exercise_video_suggestions_status check (status in ('pending', 'accepted', 'rejected', 'dismissed')),
  decided_by  uuid references public.profiles (id) on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now(),
  constraint exercise_video_suggestions_once unique (exercise_id, video_id)
);
create index exercise_video_suggestions_tenant_idx on public.exercise_video_suggestions (tenant_id, status);

-- A suggestion belongs to its exercise's studio, whatever the writer said.
create function public.exercise_video_suggestions_tenant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select e.tenant_id into new.tenant_id from public.exercises e where e.id = new.exercise_id;
  return new;
end;
$$;
revoke execute on function public.exercise_video_suggestions_tenant() from public, anon, authenticated;

create trigger exercise_video_suggestions_tenant
  before insert or update of exercise_id on public.exercise_video_suggestions
  for each row execute function public.exercise_video_suggestions_tenant();

alter table public.video_sources enable row level security;
alter table public.youtube_videos enable row level security;
alter table public.exercise_video_suggestions enable row level security;

-- The shared channels are anyone's to read; a studio's own channel only its staff's.
create policy video_sources_select on public.video_sources
  for select to authenticated
  using (tenant_id is null or public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

-- A clip is as visible as its channel.
create policy youtube_videos_select on public.youtube_videos
  for select to authenticated
  using (exists (select 1 from public.video_sources s where s.id = source_id));

-- Suggestions are the trainer's working list: no client sees one, not even for an exercise
-- they are doing.
create policy exercise_video_suggestions_select on public.exercise_video_suggestions
  for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

create policy exercise_video_suggestions_decide on public.exercise_video_suggestions
  for update to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]));

-- This project revokes default privileges: nothing is reachable until granted (service_role
-- included). Staff may change a suggestion's decision and nothing else about it.
grant select on public.video_sources to authenticated;
grant select on public.youtube_videos to authenticated;
grant select on public.exercise_video_suggestions to authenticated;
grant update (status, decided_by, decided_at) on public.exercise_video_suggestions to authenticated;
grant select, insert, update, delete on public.video_sources to service_role;
grant select, insert, update, delete on public.youtube_videos to service_role;
grant select, insert, update, delete on public.exercise_video_suggestions to service_role;

-- His six (2026-11-12), with what each is strongest for, in his words: T Nation and Renaissance
-- Periodization for barbell and hypertrophy work, Muscle & Strength for machines and cables,
-- DAREBEE and Calisthenicmovement for bodyweight and mobility, Scott Herman as the catch-all.
insert into public.video_sources (handle, label, prefers) values
  ('@Tnation', 'T Nation', array['barbell', 'free-weight']),
  ('@muscleandstrength', 'Muscle & Strength', array['machine', 'free-weight']),
  ('@scotthermanfitness', 'Scott Herman Fitness', array[]::text[]),
  ('@RenaissancePeriodization', 'Renaissance Periodization', array['barbell', 'machine', 'free-weight']),
  ('@darebees', 'DAREBEE', array['bodyweight', 'mobility']),
  ('@calimove', 'Calisthenicmovement', array['bodyweight', 'mobility']);

-- ---- the trainer's screen ---------------------------------------------------------------------

-- What there is to review: each exercise with no video and a clip waiting, its best waiting clip,
-- a page at a time; the count by category; and the exercises he skipped. One jsonb value, as the
-- caller (SECURITY INVOKER: the policies above decide), so a big library is never cut at 1000 rows.
-- Categories are listed in the order the app passes (lib/exercise-categories), then by name.
create function public.video_suggestion_queue(
  _tenant uuid,
  _category text default null,
  _limit integer default 20,
  _offset integer default 0,
  _categories text[] default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.has_tenant_role(_tenant, array['owner', 'trainer', 'admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;

  with open as (
    select e.id, e.name, e.category
      from public.exercises e
     where e.tenant_id = _tenant and e.is_active and coalesce(btrim(e.video_url), '') = ''
  ),
  waiting as (
    select s.id, s.exercise_id, s.video_id, s.score,
           row_number() over (partition by s.exercise_id order by s.rank, s.score desc, s.id) as pos,
           count(*) over (partition by s.exercise_id) as n
      from public.exercise_video_suggestions s
      join open o on o.id = s.exercise_id
     where s.status = 'pending'
  ),
  firsts as (
    select w.*, o.name, o.category,
           (select count(*) from public.exercise_video_suggestions d
             where d.exercise_id = w.exercise_id and d.status in ('rejected')) as passed
      from waiting w
      join open o on o.id = w.exercise_id
     where w.pos = 1
  ),
  skipped as (
    -- One of its skipped clips stands for the exercise: "offer again" restores them all.
    select distinct on (o.id) o.id, o.name, o.category, s.id as suggestion_id
      from open o
      join public.exercise_video_suggestions s on s.exercise_id = o.id and s.status = 'dismissed'
     where not exists (select 1 from waiting w where w.exercise_id = o.id)
     order by o.id, s.rank, s.id
  )
  select jsonb_build_object(
    'total', (select count(*) from firsts f where _category is null or f.category = _category),
    'by_category', coalesce((select jsonb_object_agg(c.category, c.n) from (select category, count(*) as n from firsts group by category) c), '{}'::jsonb),
    'items', coalesce((
      select jsonb_agg(x order by coalesce(array_position(_categories, x.category), 1000), x.category, x.exercise_name, x.exercise_id)
        from (
          select f.id as suggestion_id, f.exercise_id, f.name as exercise_name, f.category,
                 v.id as video_id, v.title, src.label as channel, v.duration_seconds, v.portrait,
                 f.n as waiting, f.passed
            from firsts f
            join public.youtube_videos v on v.id = f.video_id
            join public.video_sources src on src.id = v.source_id
           where _category is null or f.category = _category
           order by coalesce(array_position(_categories, f.category), 1000), f.category, f.name, f.exercise_id
           limit greatest(1, least(_limit, 100)) offset greatest(0, _offset)
        ) x
    ), '[]'::jsonb),
    'skipped', coalesce((
      select jsonb_agg(jsonb_build_object('exercise_id', k.id, 'name', k.name, 'category', k.category, 'suggestion_id', k.suggestion_id) order by k.category, k.name)
        from (select * from skipped order by category, name limit 200) k
    ), '[]'::jsonb),
    'skipped_total', (select count(*) from skipped)
  ) into result;

  return result;
end;
$$;

-- Accept: the clip becomes the exercise's video, if it still has none. Returns the link written,
-- or null when a video was added meanwhile (his own wins; the suggestion stays undecided).
create function public.accept_video_suggestion(_suggestion uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s    record;
  link text;
begin
  select x.id, x.tenant_id, x.exercise_id, x.status, v.id as video, v.portrait
    into s
    from public.exercise_video_suggestions x
    join public.youtube_videos v on v.id = x.video_id
   where x.id = _suggestion;
  if not found then
    raise exception 'suggestion not found' using errcode = 'P0002';
  end if;
  if not public.has_tenant_role(s.tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;
  if s.status <> 'pending' then
    raise exception 'that suggestion has already been decided';
  end if;

  link := case when s.portrait then 'https://youtube.com/shorts/' || s.video else 'https://youtu.be/' || s.video end;

  update public.exercises e
     set video_url = link, updated_at = now()
   where e.id = s.exercise_id and coalesce(btrim(e.video_url), '') = '';
  if not found then
    return null;
  end if;

  update public.exercise_video_suggestions
     set status = 'accepted', decided_by = public.current_profile_id(), decided_at = now()
   where id = _suggestion;
  return link;
end;
$$;

-- Another (this clip is wrong: never offer it again), skip (nothing for this exercise for now),
-- or restore (offer a skipped exercise's clips again). Staff only, by the policies above.
create function public.decide_video_suggestion(_suggestion uuid, _decision text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s record;
begin
  select x.id, x.tenant_id, x.exercise_id, x.status into s
    from public.exercise_video_suggestions x where x.id = _suggestion;
  if not found then
    raise exception 'suggestion not found' using errcode = 'P0002';
  end if;
  if not public.has_tenant_role(s.tenant_id, array['owner', 'trainer', 'admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;

  if _decision = 'another' then
    if s.status <> 'pending' then
      raise exception 'that suggestion has already been decided';
    end if;
    update public.exercise_video_suggestions
       set status = 'rejected', decided_by = public.current_profile_id(), decided_at = now()
     where id = s.id;
  elsif _decision = 'skip' then
    update public.exercise_video_suggestions
       set status = 'dismissed', decided_by = public.current_profile_id(), decided_at = now()
     where exercise_id = s.exercise_id and status = 'pending';
  elsif _decision = 'restore' then
    update public.exercise_video_suggestions
       set status = 'pending', decided_by = null, decided_at = null
     where exercise_id = s.exercise_id and status = 'dismissed';
  else
    raise exception 'unknown decision';
  end if;
end;
$$;

-- ---- the cron's side (service role only) ------------------------------------------------------

-- The exercises a studio needs clips for: active, no video, nothing waiting and not skipped; with
-- every clip each was offered before, which is never offered again.
create function public.exercises_needing_videos(_tenant uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'name', e.name, 'category', e.category,
           'seen', coalesce((select jsonb_agg(s.video_id) from public.exercise_video_suggestions s where s.exercise_id = e.id), '[]'::jsonb)
         ) order by e.id), '[]'::jsonb)
    from public.exercises e
   where e.tenant_id = _tenant
     and e.is_active
     and coalesce(btrim(e.video_url), '') = ''
     and not exists (
       select 1 from public.exercise_video_suggestions s
        where s.exercise_id = e.id and s.status in ('pending', 'dismissed')
     );
$$;

revoke execute on function public.video_suggestion_queue(uuid, text, integer, integer, text[]) from public, anon;
grant execute on function public.video_suggestion_queue(uuid, text, integer, integer, text[]) to authenticated, service_role;
revoke execute on function public.accept_video_suggestion(uuid) from public, anon;
grant execute on function public.accept_video_suggestion(uuid) to authenticated, service_role;
revoke execute on function public.decide_video_suggestion(uuid, text) from public, anon;
grant execute on function public.decide_video_suggestion(uuid, text) to authenticated, service_role;
revoke execute on function public.exercises_needing_videos(uuid) from public, anon, authenticated;
grant execute on function public.exercises_needing_videos(uuid) to service_role;
