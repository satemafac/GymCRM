-- The storefront's read, as an RPC.
--
-- Fixes a whole-path gap: `programs_public_select` correctly lets anon read published rows,
-- but the page also has to resolve /p/<tenant-slug>/<program-slug>, and `tenants_select` is
-- `to authenticated` + is_tenant_member. So the tenant lookup returned nothing for a visitor
-- with no session and every storefront 404'd, however published the program was.
--
-- Widening `tenants` RLS to anon was the obvious fix and the wrong one: RLS is row-level, so
-- exposing the row exposes `branding` and `policies` too — internal configuration that has no
-- business in a shop window. A SECURITY DEFINER function gives COLUMN-level control instead:
-- it returns exactly the eight fields the page renders and nothing else.
--
-- Being SECURITY DEFINER, the WHERE clause is the entire gate, so `p.is_published` is
-- load-bearing: without it this would happily serve drafts to anyone who guessed a slug.
create or replace function public.public_program(_tenant_slug text, _program_slug text)
returns table (
  id           uuid,
  title        text,
  summary      text,
  description  text,
  price_cents  integer,
  currency     text,
  tenant_id    uuid,
  tenant_name  text
)
language sql
security definer
set search_path = ''
stable
as $$
  select p.id, p.title, p.summary, p.description, p.price_cents, p.currency, t.id, t.name
  from public.programs p
  join public.tenants t on t.id = p.tenant_id
  where t.slug = lower(btrim(_tenant_slug))
    and lower(p.slug) = lower(btrim(_program_slug))
    and p.is_published
$$;

-- Least privilege: revoke the implicit grant, then hand it back only to the roles that need it.
revoke all on function public.public_program(text, text) from public;
grant execute on function public.public_program(text, text) to anon, authenticated;
