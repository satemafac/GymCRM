-- Form-check videos: a client films a set, the trainer critiques it.
--
-- Straight from the trainer: "if there was a way to where it gives people that do virtual
-- training an option to send videos of their exercises so I can critique and send feedback
-- back to them." Attached to the EXERCISE inside a workout rather than to a chat thread,
-- because "your left knee is caving on rep 3" is about a movement, not about a conversation.
--
-- Text feedback only in v1. There is no MediaRecorder anywhere in this codebase, and the
-- category's cautionary tale is My PT Hub's voice notes recording as 0 seconds — worth
-- proving the upload path carries video reliably before adding a second recorder on top.
--
-- This is also the app's first BROWSER-DIRECT upload. Both existing uploaders (avatars,
-- check-in photos) post a File through a server action, which is capped at 3 MB by
-- next.config.ts under Vercel's 4.5 MB request ceiling. A phone video clears that in about
-- two seconds of footage, so the browser has to talk to storage itself with a signed URL the
-- server mints.

alter type public.notification_type add value if not exists 'form_video_submitted';
alter type public.notification_type add value if not exists 'form_video_reviewed';

-- --------------------------------------------------------------------------
-- The bucket
-- --------------------------------------------------------------------------

-- Private, like every other bucket here. 100 MB is generous for the 30-60 seconds of phone
-- footage a form check actually needs, and deliberately below the 200 MB competitors allow:
-- a client on gym wifi uploading a three-minute 4K clip is a failed upload, not a feature.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'form-videos',
  'form-videos',
  false,
  104857600,
  array['video/mp4', 'video/quicktime', 'video/webm']
)
on conflict (id) do nothing;

-- Keyed <tenant_id>/<client_id>/<assignment_id>/<uuid>, and BOTH of the first two segments
-- are checked for the same reason check-in photos check both: validating only the client
-- segment would let someone write into another tenant's namespace, landing attacker-chosen
-- video where that tenant's staff will open it.
create policy form_videos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'form-videos'
    and public.is_tenant_member((storage.foldername(name))[1]::uuid)
    and public.manages_client((storage.foldername(name))[2]::uuid)
  );

-- The upload is resumable and may re-PUT the same key; an overwrite is an UPDATE.
create policy form_videos_update on storage.objects for update to authenticated
  using (
    bucket_id = 'form-videos'
    and public.manages_client((storage.foldername(name))[2]::uuid)
  )
  with check (
    bucket_id = 'form-videos'
    and public.is_tenant_member((storage.foldername(name))[1]::uuid)
    and public.manages_client((storage.foldername(name))[2]::uuid)
  );

create policy form_videos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'form-videos'
    and (
      public.manages_client((storage.foldername(name))[2]::uuid)
      or public.has_tenant_role(
        (storage.foldername(name))[1]::uuid,
        array['owner','trainer','admin']::public.app_role[]
      )
    )
  );

-- The client can withdraw a video of their own body. Staff cannot delete it through the app:
-- a trainer removing the evidence a client submitted is not a feature.
create policy form_videos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'form-videos'
    and public.manages_client((storage.foldername(name))[2]::uuid)
  );

-- --------------------------------------------------------------------------
-- The record
-- --------------------------------------------------------------------------

create type public.form_video_status as enum ('pending', 'submitted', 'reviewed');

create table if not exists public.form_videos (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants (id) on delete cascade,
  client_id        uuid not null references public.profiles (id) on delete cascade,
  assignment_id    uuid not null references public.workout_assignments (id) on delete cascade,
  -- Which exercise on the sheet. Nullable and ON DELETE SET NULL: the trainer editing a
  -- template must not delete a client's video, and the denormalised name below keeps the
  -- record readable afterwards — the same reasoning as workout_assignments.title.
  template_item_id uuid references public.workout_template_items (id) on delete set null,
  exercise_name    text not null,
  storage_path     text not null unique,
  -- 'pending' until the browser confirms the upload landed. A row that never leaves pending
  -- is an abandoned upload and is invisible to everyone.
  status           public.form_video_status not null default 'pending',
  client_note      text,
  trainer_note     text,
  reviewed_at      timestamptz,
  reviewed_by      uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now()
);

create index if not exists form_videos_client_idx
  on public.form_videos (tenant_id, client_id, created_at desc);
-- The trainer's review queue: submitted-but-unreviewed, newest first.
create index if not exists form_videos_queue_idx
  on public.form_videos (tenant_id, created_at desc)
  where status = 'submitted';
create index if not exists form_videos_assignment_idx
  on public.form_videos (assignment_id);

alter table public.form_videos enable row level security;

create policy form_videos_select on public.form_videos for select to authenticated
  using (
    public.manages_client(client_id)
    or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
  );

-- The client submits. WITH CHECK ties the row to an assignment they actually own, so a
-- crafted call cannot hang a video off someone else's workout.
create policy form_videos_insert on public.form_videos for insert to authenticated
  with check (
    public.manages_client(client_id)
    and exists (
      select 1 from public.workout_assignments a
      where a.id = assignment_id
        and a.client_id = form_videos.client_id
        and a.tenant_id = form_videos.tenant_id
    )
  );

-- The client confirms their own upload and can edit their note; staff write the feedback.
create policy form_videos_update_own on public.form_videos for update to authenticated
  using (public.manages_client(client_id))
  with check (public.manages_client(client_id));

create policy form_videos_update_staff on public.form_videos for update to authenticated
  using (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]))
  with check (public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));

-- Withdrawing is the client's alone, matching the storage policy above.
create policy form_videos_delete_own on public.form_videos for delete to authenticated
  using (public.manages_client(client_id));

-- A row-level policy can say WHO may update, not WHICH COLUMNS. Without this, the client's
-- own update policy lets them set status='reviewed' and write a trainer_note — clearing
-- their video out of the trainer's queue unread, with fabricated coaching attached to it.
-- Low stakes on their own video, but it defeats the queue, so the guard is a trigger. Same
-- shape as profiles_guard_client_type, and for the same reason: moving a control out of the
-- UI is not the same as making it unreachable.
create or replace function public.form_videos_guard_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.trainer_note is distinct from old.trainer_note
     or new.reviewed_at is distinct from old.reviewed_at
     or new.reviewed_by is distinct from old.reviewed_by
     or (new.status = 'reviewed' and old.status is distinct from 'reviewed') then
    -- A null uid is the service role. Everything with a JWT must be staff of the tenant.
    if auth.uid() is not null
       and not public.has_tenant_role(
         new.tenant_id, array['owner','trainer','admin']::public.app_role[]
       ) then
      raise exception 'only your trainer can review a form check'
        using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists form_videos_guard_review on public.form_videos;
create trigger form_videos_guard_review
  before update on public.form_videos
  for each row execute function public.form_videos_guard_review();

revoke execute on function public.form_videos_guard_review() from public, anon, authenticated;

-- Defaults are revoked for anon/authenticated (20260719000003), and revoking from `public`
-- would drop service_role's implicit grant — name both, the way client_tags does.
revoke all on public.form_videos from anon, authenticated;
grant select, insert, update, delete on public.form_videos to authenticated;
grant select, insert, update, delete on public.form_videos to service_role;
