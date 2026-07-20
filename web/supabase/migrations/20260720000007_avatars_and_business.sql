-- Profile pictures for everyone, and an editable business bio for trainers.

-- --------------------------------------------------------------------------
-- Business bio
-- --------------------------------------------------------------------------

-- The tenant already carries the business NAME; a bio is the short "about your coach" blurb
-- a client reads. tenants_update (owner/admin) already exists as a POLICY, but the
-- least-privilege pass revoked UPDATE and never granted it back — so a trainer couldn't
-- edit their own workspace at all. Grant it, column-scoped to the two things the business
-- editor touches, so even a crafted request can't rewrite slug / branding / policies / the
-- locations blob.
alter table public.tenants add column if not exists bio text;

grant update (name, bio) on public.tenants to authenticated;

-- --------------------------------------------------------------------------
-- Avatars
-- --------------------------------------------------------------------------

-- Private, like check-in photos — a face is PII, and this app is multi-tenant. Reads go
-- through short-lived signed URLs minted server-side, never a public path. Much smaller cap
-- than progress photos: an avatar is a thumbnail, not a full-frame progress shot.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do nothing;

-- Object key is <tenant_id>/<profile_id>/avatar — three segments so foldername() yields
-- [tenant, profile] and [2] resolves, exactly as the check-in-photos policies rely on. The
-- profile segment is what scopes writes, so a member can only ever touch their own avatar
-- (or a dependent they manage) even inside their own tenant.
create policy avatars_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and public.is_tenant_member((storage.foldername(name))[1]::uuid)
    and public.manages_client((storage.foldername(name))[2]::uuid)
  );

-- A member reads their own (and dependents'); staff read any member of their tenant, so the
-- trainer can see a client's photo on the client screen.
create policy avatars_select on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      public.manages_client((storage.foldername(name))[2]::uuid)
      or public.has_tenant_role(
        (storage.foldername(name))[1]::uuid,
        array['owner', 'trainer', 'admin']::public.app_role[]
      )
    )
  );

-- Changing an avatar overwrites the object (upsert), which is an UPDATE on storage.objects.
create policy avatars_update on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and public.manages_client((storage.foldername(name))[2]::uuid)
  )
  with check (
    bucket_id = 'avatars'
    and public.is_tenant_member((storage.foldername(name))[1]::uuid)
    and public.manages_client((storage.foldername(name))[2]::uuid)
  );

create policy avatars_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and public.manages_client((storage.foldername(name))[2]::uuid)
  );
