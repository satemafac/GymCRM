-- Selling a calendar program (O8).
--
-- Terrence, 2026-10-04: a low-cost six-week program sold from an Instagram link (his
-- "challenges"), managed with his workouts rather than on the Business page. The model is
-- already in place — `assign_program` (20261012000001) takes a purchase and marks the buyer's
-- workouts as bought — so what is new here is only what the storefront has to SAY about one.

-- What a buyer gets, as a short checklist on the program's page — HubFit's package "benefits"
-- (competitor-ux-notes §8a, #32 and #58). Ten lines at most; each line's length is the app's to
-- check (lib/validators.ts), the count is the database's.
alter table public.programs
  add column if not exists benefits text[] not null default '{}';

alter table public.programs
  add constraint programs_benefits_count check (cardinality(benefits) <= 10);

-- The storefront's read grows the shape of a calendar program: how long it runs and how many
-- workouts it holds. A visitor cannot read program_workouts (staff only), so the count is
-- worked out here, in the one definer function the public may call. Still published-only.
-- The return type changes, so it is dropped and made again — and re-granted, because a new
-- function starts with nothing.
drop function if exists public.public_program(text, text);

create function public.public_program(_tenant_slug text, _program_slug text)
returns table (
  id            uuid,
  title         text,
  summary       text,
  description   text,
  price_cents   integer,
  currency      text,
  tenant_id     uuid,
  tenant_name   text,
  kind          text,
  weeks         integer,
  workout_count integer,
  benefits      text[]
)
language sql
security definer
set search_path = ''
stable
as $$
  select p.id, p.title, p.summary, p.description, p.price_cents, p.currency, t.id, t.name,
         p.kind, p.weeks,
         case when p.kind = 'calendar'
              then (select count(*)::integer from public.program_workouts pw where pw.program_id = p.id)
              else (select count(*)::integer from public.program_templates pt where pt.program_id = p.id)
         end,
         p.benefits
  from public.programs p
  join public.tenants t on t.id = p.tenant_id
  where t.slug = lower(btrim(_tenant_slug))
    and lower(p.slug) = lower(btrim(_program_slug))
    and p.is_published
$$;

revoke all on function public.public_program(text, text) from public;
grant execute on function public.public_program(text, text) to anon, authenticated, service_role;

-- The buy action's last check before Stripe takes any money (actions/buy-program.ts). Published
-- is not enough: a calendar program whose schedule he empties while it is on sale is still
-- published, and provisioning refuses to deliver an empty program — so a buyer would be charged
-- for nothing. A visitor cannot count program_workouts (staff only), so this answers yes or no
-- and nothing more; for an unpublished or unknown id it says no, the same as the storefront.
create function public.program_buyable(_program uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.programs p
    where p.id = _program
      and p.is_published
      and (p.kind <> 'calendar'
           or exists (select 1 from public.program_workouts pw where pw.program_id = p.id))
  )
$$;

revoke all on function public.program_buyable(uuid) from public;
grant execute on function public.program_buyable(uuid) to anon, authenticated, service_role;
