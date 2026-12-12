-- O17 step 2: a studio's own channel, first (his email of 2026-12-11: "Here is the link to our
-- YouTube channel"). video_sources already took a row with a tenant (20261128000001); until now the
-- matcher read only the shared channels. Now:
--   * a studio has at most one channel of its own, set by its staff on Library › Suggested videos
--     (written by the service role after the staff check, like every video_sources row);
--   * its clips are matched against EVERY exercise of that studio with no video, even one with
--     shared-channel clips already waiting, because his own demonstration beats anyone's;
--   * and in the queue they come first.
-- Only that studio ever sees them: video_sources and youtube_videos are readable by the source's
-- studio (20261128000001's policies), and suggestions are written per studio.

create unique index video_sources_one_own on public.video_sources (tenant_id) where tenant_id is not null;

-- A channel is a source once. Clips are stored once per video (youtube_videos.id), so a second row
-- for the same channel — a studio adding one of the shared six, or another studio's — would move
-- those clips onto its own row on its next read, and out of everyone else's suggestions.
create unique index video_sources_one_channel on public.video_sources (channel_id) where channel_id is not null;

-- Every active exercise of the studio without a video, with every clip it was ever offered (so a
-- clip is never offered twice). exercises_needing_videos leaves out an exercise with clips waiting
-- or set aside; this one does not, because the studio's own clip should still reach it.
create function public.exercises_open_for_own_channel(_tenant uuid)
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
     and coalesce(btrim(e.video_url), '') = '';
$$;
revoke execute on function public.exercises_open_for_own_channel(uuid) from public, anon, authenticated;
grant execute on function public.exercises_open_for_own_channel(uuid) to service_role;

-- The queue, as 20261128000001 wrote it, with the studio's own clips first for each exercise.
create or replace function public.video_suggestion_queue(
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
    -- The studio's own channel's clips first, then the best of the rest.
    select s.id, s.exercise_id, s.video_id, s.score,
           row_number() over (partition by s.exercise_id
                              order by (src.tenant_id is not null) desc, s.rank, s.score desc, s.id) as pos,
           count(*) over (partition by s.exercise_id) as n
      from public.exercise_video_suggestions s
      join open o on o.id = s.exercise_id
      join public.youtube_videos v on v.id = s.video_id
      join public.video_sources src on src.id = v.source_id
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

