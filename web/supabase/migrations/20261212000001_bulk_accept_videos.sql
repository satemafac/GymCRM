-- Suggested videos, several at once (O17): the ones he ticks, or every exercise's first clip in
-- one go, "in case Terrence wants to get them all in quickly". Both are loops over
-- accept_video_suggestion (20261128000001), so every rule it keeps holds for each clip: staff of
-- that clip's studio only, a blank video only (his own always wins), and each suggestion decided
-- once. SECURITY INVOKER, like it: RLS decides what each write may touch.

-- The ones he ticked. One already decided (by him in another tab, say) is passed over, and the
-- rest still go in; the count says how many did. A caller who is not staff of a clip's studio adds
-- nothing for it.
create function public.accept_video_suggestions(_suggestions uuid[])
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  _id    uuid;
  _added integer := 0;
begin
  if coalesce(array_length(_suggestions, 1), 0) > 500 then
    raise exception 'too many at once';
  end if;
  foreach _id in array coalesce(_suggestions, '{}'::uuid[]) loop
    begin
      if public.accept_video_suggestion(_id) is not null then
        _added := _added + 1;
      end if;
    exception
      -- accept_video_suggestion's own refusals: not found, not allowed, already decided.
      when sqlstate 'P0001' or sqlstate 'P0002' then null;
    end;
  end loop;
  return _added;
end;
$$;
revoke execute on function public.accept_video_suggestions(uuid[]) from public, anon;
grant execute on function public.accept_video_suggestions(uuid[]) to authenticated, service_role;

-- Every exercise's FIRST clip — the one its card shows — for the studio, or one category of it.
-- The order is the queue's (20261211000001): the studio's own channel first, then rank, score and
-- id, so "Use all" adds exactly the clips he was looking at. verify:video-suggestions:db holds the
-- two together.
create function public.accept_all_video_suggestions(_tenant uuid, _category text default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r      record;
  _added integer := 0;
begin
  if not public.has_tenant_role(_tenant, array['owner', 'trainer', 'admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;
  for r in
    select distinct on (s.exercise_id) s.id
      from public.exercise_video_suggestions s
      join public.exercises e on e.id = s.exercise_id
      join public.youtube_videos v on v.id = s.video_id
      join public.video_sources src on src.id = v.source_id
     where s.tenant_id = _tenant
       and s.status = 'pending'
       and e.tenant_id = _tenant
       and e.is_active
       and coalesce(btrim(e.video_url), '') = ''
       and (_category is null or e.category = _category)
     order by s.exercise_id, (src.tenant_id is not null) desc, s.rank, s.score desc, s.id
  loop
    begin
      if public.accept_video_suggestion(r.id) is not null then
        _added := _added + 1;
      end if;
    exception
      when sqlstate 'P0001' or sqlstate 'P0002' then null;
    end;
  end loop;
  return _added;
end;
$$;
revoke execute on function public.accept_all_video_suggestions(uuid, text) from public, anon;
grant execute on function public.accept_all_video_suggestions(uuid, text) to authenticated, service_role;
