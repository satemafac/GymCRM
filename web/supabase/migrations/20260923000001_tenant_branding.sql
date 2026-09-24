-- Tenant branding: a logo and an accent colour the trainer sets himself.
--
-- `tenants.branding` has existed since 20260707000001, documented as
-- `{logo_url, primary_color, accent_color, theme}` — and written exactly once, at signup, as
-- `{"theme":"dark"}`. Nothing has ever read it. Go-live 1.7 asks Terrence for a logo and
-- colours and the app has had nowhere to put them, so that row has been blocked on us rather
-- than on him. Phase 3.7 §7.

-- ---------------------------------------------------------------------------
-- 1. The logo bucket
-- ---------------------------------------------------------------------------

-- PUBLIC, unlike `avatars`. A face is PII and reads through a signed URL; a business logo is
-- the opposite — it is meant to be seen, including by anonymous visitors on the public
-- storefront (`/p/<tenant>/<program>`), where there is no session to sign a URL with. Making
-- it private would mean minting signed URLs for anon users, which is ceremony protecting
-- something nobody is hiding.
--
-- Small cap on purpose: this is a header mark, not artwork. 512 KB is generous for a PNG or
-- an SVG and small enough that a trainer cannot make his clients download a 4 MB photo on
-- gym wifi every time the app opens. SVG is allowed because a logo is exactly the case for
-- it — see the write policy below for why that is safe here.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'branding',
  'branding',
  true,
  524288,
  array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
)
on conflict (id) do nothing;

-- Object key is `<tenant_id>/logo`, so foldername()[1] is the tenant and the whole key space
-- is partitioned by it. Staff-only: a client uploading over their trainer's logo would be
-- defacement, not a feature.
--
-- On SVG: an SVG can carry script, and this bucket is public. It is safe HERE because the
-- only people who can write are the owner and trainers of that tenant — the same people
-- already trusted with the waiver text and the exercise demo links — and because the app
-- renders it through <img>, which does not execute script in an SVG. It is never inlined.
create policy branding_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'branding'
    and public.has_tenant_role(
      (storage.foldername(name))[1]::uuid,
      array['owner', 'trainer', 'admin']::public.app_role[]
    )
  );

-- Replacing a logo is an upsert, which is an UPDATE on storage.objects.
create policy branding_update on storage.objects for update to authenticated
  using (
    bucket_id = 'branding'
    and public.has_tenant_role(
      (storage.foldername(name))[1]::uuid,
      array['owner', 'trainer', 'admin']::public.app_role[]
    )
  );

create policy branding_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'branding'
    and public.has_tenant_role(
      (storage.foldername(name))[1]::uuid,
      array['owner', 'trainer', 'admin']::public.app_role[]
    )
  );

-- A SELECT policy IS needed, despite the bucket being public.
--
-- `public` governs the anonymous HTTP read path — it does not switch off RLS on the
-- `storage.objects` TABLE. An upsert has to look before it writes, so without this the
-- trainer's own upload failed with "new row violates row-level security policy" while every
-- part of the write predicate evaluated true. Found by uploading a file, not by reading the
-- policy back.
--
-- Permissive on purpose: these objects are already served to anyone with the URL, so
-- restricting the table read would protect nothing while breaking the write.
create policy branding_select on storage.objects for select to authenticated
  using (bucket_id = 'branding');

-- ---------------------------------------------------------------------------
-- 2. Writing the branding blob
-- ---------------------------------------------------------------------------

-- An RPC rather than a column grant, for the same reason `set_tenant_policies` is one:
-- `branding` is a jsonb blob, and granting UPDATE on the column would let a crafted request
-- rewrite anything inside it — including `theme`, which the app reads to decide how the whole
-- product looks. This function writes exactly two keys and leaves the rest of the object
-- alone.
create or replace function public.set_tenant_branding(
  _tenant uuid,
  _logo_url text,
  _accent_color text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;

  -- A 6-digit hex or nothing. The colour is interpolated into a CSS custom property, so
  -- anything else is a style-injection sink: `red;}body{display:none` would be a valid text
  -- value and a broken app. Validated here as well as in Zod because the database is the
  -- boundary and the form is not.
  if _accent_color is not null and _accent_color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'accent colour must be a 6-digit hex like #4FB584';
  end if;

  -- The logo is a storage object KEY, never a URL. Accepting a URL would let a trainer point
  -- their clients' app at any host on the internet, and it is rendered to their clients.
  if _logo_url is not null and _logo_url !~ ('^' || _tenant::text || '/') then
    raise exception 'logo must live in this workspace';
  end if;

  update public.tenants
    set branding = branding
      || jsonb_build_object('logo_url', _logo_url)
      || jsonb_build_object('accent_color', _accent_color)
    where id = _tenant;
end;
$$;

-- Default privileges are revoked in this project, so a new FUNCTION is unreachable until
-- granted — service_role included.
revoke execute on function public.set_tenant_branding(uuid, text, text) from public, anon;
grant execute on function public.set_tenant_branding(uuid, text, text)
  to authenticated, service_role;
